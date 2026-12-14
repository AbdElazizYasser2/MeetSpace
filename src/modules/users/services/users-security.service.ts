import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { UserMessages } from '../../../common/constants/messages.constant';
import { USER_STATUS } from '../../../common/constants/users.constant';
import { emailVerificationTemplate } from '../../../infrastructure/mail/templates/email-verification.template';
import { passwordChangedTemplate } from '../../../infrastructure/mail/templates/password-changed.template';
import { SendEmailProducer } from '../../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../../infrastructure/queues/send-email.queue';
import { ChangePasswordDto } from '../../auth/dtos/change-password.dto';
import { AuthTokenService } from '../../auth/services/auth-token.service';
import { PasswordService } from '../../auth/services/password.service';
import {
  VERIFICATION_TOKEN_PATTERN,
  VERIFICATION_TTL_MS,
} from '../helpers/users.constants';
import { UsersRepository } from '../users.repository';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class UsersSecurityService {
  private readonly logger = new Logger(UsersSecurityService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordService: PasswordService,
    private readonly authTokenService: AuthTokenService,
    private readonly emailProducer: SendEmailProducer,
    private readonly config: ConfigService,
  ) {}

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.usersRepository.findForPassword(userId);

    if (!user) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (user.status !== USER_STATUS.ACTIVE) {
      throw new ForbiddenException(UserMessages.ACCOUNT_INACTIVE);
    }

    if (
      !(await this.passwordService.compare(
        dto.currentPassword,
        user.passwordHash,
      ))
    ) {
      throw new BadRequestException(UserMessages.WRONG_PASSWORD);
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(UserMessages.SAME_PASSWORD);
    }

    const changed = await this.usersRepository.replacePassword(
      userId,
      user.passwordHash,
      await this.passwordService.hash(dto.newPassword),
    );

    if (!changed) {
      throw new ConflictException(UserMessages.PASSWORD_CHANGED_CONCURRENTLY);
    }

    try {
      await this.authTokenService.revokeAllForUser(userId);
    } catch (err) {
      this.logger.error(`Failed to revoke sessions of user ${userId}`, err);
    }

    const accessToken = await this.authTokenService.generate({
      id: user._id,
      email: user.email,
    });

    try {
      await this.emailProducer.send(SendEmailJob.PASSWORD_CHANGED, {
        to: user.email,
        subject: 'Your password was changed',
        html: passwordChangedTemplate(user.firstName),
      });
    } catch (err) {
      this.logger.error('Failed to queue password-changed email', err);
    }

    return { message: UserMessages.PASSWORD_CHANGED, accessToken };
  }

  async requestEmailVerification(userId: string): Promise<string> {
    const user = await this.usersRepository.findProfile(userId);

    if (!user) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (user.emailVerifiedAt) {
      throw new ConflictException(UserMessages.EMAIL_ALREADY_VERIFIED);
    }

    const frontendUrl = this.config.get<string>('FRONTEND_URL');

    if (!frontendUrl) {
      throw new InternalServerErrorException('FRONTEND_URL is not configured');
    }

    const token = randomBytes(32).toString('hex');

    const saved = await this.usersRepository.saveVerificationToken(
      userId,
      hashToken(token),
      new Date(Date.now() + VERIFICATION_TTL_MS),
    );

    if (!saved) {
      throw new ConflictException(UserMessages.EMAIL_ALREADY_VERIFIED);
    }

    try {
      await this.emailProducer.send(SendEmailJob.EMAIL_VERIFICATION, {
        to: user.email,
        subject: 'Verify your email',
        html: emailVerificationTemplate(
          user.firstName,
          `${frontendUrl.replace(/\/+$/, '')}/verify-email?token=${token}`,
        ),
      });
    } catch (err) {
      this.logger.error('Failed to queue verification email', err);
      throw new ServiceUnavailableException(
        UserMessages.VERIFICATION_UNAVAILABLE,
      );
    }

    return UserMessages.VERIFICATION_SENT;
  }

  async verifyEmail(token: string): Promise<string> {
    if (!VERIFICATION_TOKEN_PATTERN.test(token)) {
      throw new BadRequestException(UserMessages.INVALID_VERIFICATION);
    }

    const consumed = await this.usersRepository.consumeVerificationToken(
      hashToken(token.toLowerCase()),
    );

    if (!consumed) {
      throw new BadRequestException(UserMessages.INVALID_VERIFICATION);
    }

    return UserMessages.EMAIL_VERIFIED;
  }
}
