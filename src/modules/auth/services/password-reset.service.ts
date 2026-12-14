import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';

import { resetPasswordTemplate } from '../../../infrastructure/mail/templates/reset-password.template';
import { SendEmailProducer } from '../../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../../infrastructure/queues/send-email.queue';
import { User } from '../../users/schemas/users.schema';
import { AuthTokenService } from './auth-token.service';
import { PasswordService } from './password.service';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
    private readonly passwordService: PasswordService,
    private readonly emailProducer: SendEmailProducer,
    private readonly config: ConfigService,
    private readonly authTokenService: AuthTokenService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async forgotPassword(email: string): Promise<string> {
    const lowerEmail = email.trim().toLowerCase();

    const response =
      'If an account exists with this email, a reset link has been sent.';

    const user = await this.userModel
      .findOne({
        email: lowerEmail,
        deletedAt: null,
      })
      .select('_id')
      .lean()
      .exec();

    if (!user) {
      return response;
    }

    const frontendUrl = this.config.get<string>('FRONTEND_URL');

    if (!frontendUrl) {
      throw new InternalServerErrorException('FRONTEND_URL is not configured');
    }

    const token = randomBytes(32).toString('hex');

    await this.userModel.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetTokenHash: this.hashToken(token),
          passwordResetTokenExpiry: new Date(Date.now() + 15 * 60 * 1000),
        },
      },
    );

    const resetLink = `${frontendUrl}/reset-password?token=${token}`;

    try {
      await this.emailProducer.send(SendEmailJob.PASSWORD_RESET, {
        to: lowerEmail,
        subject: 'Reset Password',
        html: resetPasswordTemplate(user.firstName, resetLink),
        text: `Click here to reset your password: ${resetLink}`,
      });
    } catch (err) {
      this.logger.error(
        'Failed to queue reset password email',
        err instanceof Error ? err.stack : String(err),
      );
    }

    return response;
  }

  async resetPassword(token: string, newPassword: string): Promise<string> {
    const hashedToken = this.hashToken(token);

    const hashedPassword = await this.passwordService.hash(newPassword);

    const user = await this.userModel
      .findOneAndUpdate(
        {
          passwordResetTokenHash: hashedToken,
          passwordResetTokenExpiry: { $gt: new Date() },
          deletedAt: null,
        },
        {
          $set: {
            passwordHash: hashedPassword,
            passwordChangedAt: new Date(),
          },
          $unset: {
            passwordResetTokenHash: 1,
            passwordResetTokenExpiry: 1,
          },
        },
        {
          new: true,
        },
      )
      .select('_id')
      .lean()
      .exec();

    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    await this.authTokenService.revokeAllForUser(user._id.toString());

    return 'Your password has been updated successfully';
  }
}
