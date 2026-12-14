import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';

import { AuthMessages } from '../../common/constants/messages.constant';
import { USER_STATUS } from '../../common/constants/users.constant';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';

import { passwordChangedTemplate } from '../../infrastructure/mail/templates/password-changed.template';
import { resetPasswordTemplate } from '../../infrastructure/mail/templates/reset-password.template';
import { welcomeTemplate } from '../../infrastructure/mail/templates/welcome.template';
import { SendEmailProducer } from '../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../infrastructure/queues/send-email.queue';

import { AuthRepository } from './auth.repository';

import { ForgotPasswordDto } from './dtos/forgot-password.dto';
import { LoginDto } from './dtos/login.dto';
import { RegisterDto } from './dtos/register.dto';
import { ResetPasswordDto } from './dtos/reset-password.dto';

import { RESET_TOKEN_PATTERN } from './helpers/auth.constants';
import { toAuthUser } from './helpers/auth.utils';

import { AuthTokenService } from './services/auth-token.service';
import { PasswordService } from './services/password.service';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private dummyHash = '';

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly passwordService: PasswordService,
    private readonly authTokenService: AuthTokenService,
    private readonly emailProducer: SendEmailProducer,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    this.dummyHash = await this.passwordService.hash(
      randomBytes(16).toString('hex'),
    );
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();

    if (await this.authRepository.existsByEmail(email)) {
      throw new ConflictException(AuthMessages.EMAIL_ALREADY_REGISTERED);
    }

    const passwordHash = await this.passwordService.hash(dto.password);

    let user;

    try {
      user = await this.authRepository.create({
        firstName: dto.firstName,
        lastName: dto.lastName,
        email,
        passwordHash,
        ...(dto.timezone ? { timezone: dto.timezone } : {}),
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(AuthMessages.EMAIL_ALREADY_REGISTERED);
      }
      throw error;
    }

    const accessToken = await this.authTokenService.generate({
      id: user._id,
      email: user.email,
    });

    await this.queueEmail(
      SendEmailJob.WELCOME,
      user.email,
      'Welcome aboard',
      welcomeTemplate(user.firstName),
    );

    return {
      message: AuthMessages.ACCOUNT_CREATED,
      accessToken,
      user: toAuthUser(user),
    };
  }

  async login(dto: LoginDto) {
    const user = await this.authRepository.findForLogin(
      dto.email.toLowerCase(),
    );

    const isValid = await this.passwordService.compare(
      dto.password,
      user?.passwordHash ?? this.dummyHash,
    );

    if (!user || !isValid) {
      throw new UnauthorizedException(AuthMessages.INVALID_CREDENTIALS);
    }

    if (user.status !== USER_STATUS.ACTIVE) {
      throw new ForbiddenException(AuthMessages.ACCOUNT_INACTIVE);
    }

    const accessToken = await this.authTokenService.generate({
      id: user._id,
      email: user.email,
    });

    try {
      await this.authRepository.touchLastLogin(user._id);
    } catch (err) {
      this.logger.error(`Failed to update lastLoginAt for ${user._id}`, err);
    }

    return {
      message: AuthMessages.LOGIN_SUCCESS,
      accessToken,
      user: toAuthUser(user),
    };
  }

  async logout(token: string, userId: string): Promise<string> {
    await this.authTokenService.revoke(token, userId);

    return AuthMessages.LOGOUT_SUCCESS;
  }

  async logoutAll(userId: string): Promise<string> {
    await this.authTokenService.revokeAllForUser(userId);

    return AuthMessages.LOGOUT_ALL_SUCCESS;
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<string> {
    const frontendUrl = this.config.get<string>('FRONTEND_URL');

    if (!frontendUrl) {
      throw new InternalServerErrorException('FRONTEND_URL is not configured');
    }

    const token = randomBytes(32).toString('hex');

    const recipient = await this.authRepository.saveResetToken(
      dto.email.toLowerCase(),
      hashToken(token),
    );

    if (recipient) {
      const link = `${frontendUrl.replace(/\/+$/, '')}/reset-password?token=${token}`;

      await this.queueEmail(
        SendEmailJob.PASSWORD_RESET,
        recipient.email,
        'Reset your password',
        resetPasswordTemplate(recipient.firstName, link),
      );
    }

    return AuthMessages.RESET_LINK_SENT;
  }

  async resetPassword(dto: ResetPasswordDto): Promise<string> {
    if (!RESET_TOKEN_PATTERN.test(dto.token)) {
      throw new BadRequestException(AuthMessages.INVALID_RESET_TOKEN);
    }

    const tokenHash = hashToken(dto.token.toLowerCase());

    if (!(await this.authRepository.hasValidResetToken(tokenHash))) {
      throw new BadRequestException(AuthMessages.INVALID_RESET_TOKEN);
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);

    const user = await this.authRepository.consumeResetToken(
      tokenHash,
      passwordHash,
    );

    if (!user) {
      throw new BadRequestException(AuthMessages.INVALID_RESET_TOKEN);
    }

    try {
      await this.authTokenService.revokeAllForUser(user._id);
    } catch (err) {
      this.logger.error(`Failed to revoke sessions of user ${user._id}`, err);
    }

    await this.queueEmail(
      SendEmailJob.PASSWORD_CHANGED,
      user.email,
      'Your password was changed',
      passwordChangedTemplate(user.firstName),
    );

    return AuthMessages.PASSWORD_RESET_SUCCESS;
  }

  private async queueEmail(
    job: SendEmailJob,
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    try {
      await this.emailProducer.send(job, { to, subject, html });
    } catch (err) {
      this.logger.error(`Failed to queue ${job} email`, err);
    }
  }
}
