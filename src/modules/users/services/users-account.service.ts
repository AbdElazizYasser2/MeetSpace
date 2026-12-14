import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { UserMessages } from '../../../common/constants/messages.constant';
import { AccountCleanupService } from '../../account-cleanup/account-cleanup.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { AuthTokenService } from '../../auth/services/auth-token.service';
import { PasswordService } from '../../auth/services/password.service';
import { UsersRepository } from '../users.repository';
import { USER_ROLE } from '../../../common/constants/users.constant';
import { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';

@Injectable()
export class UsersAccountService {
  private readonly logger = new Logger(UsersAccountService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordService: PasswordService,
    private readonly authTokenService: AuthTokenService,
    private readonly cleanup: AccountCleanupService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async deleteMine(userId: string, password: string): Promise<string> {
    const user = await this.usersRepository.findForPassword(userId);

    if (!user) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (!(await this.passwordService.compare(password, user.passwordHash))) {
      throw new BadRequestException(UserMessages.WRONG_PASSWORD);
    }

    await this.cleanup.beforeDelete(userId, user.email);

    if (!(await this.usersRepository.anonymize(userId))) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.ACCOUNT_DELETED,
      actorId: userId,
      targetUserId: userId,
    });

    try {
      await this.authTokenService.revokeAllForUser(userId);
    } catch (err) {
      this.logger.error(`Failed to revoke sessions of user ${userId}`, err);
    }

    await this.cleanup.afterDelete(userId);

    return UserMessages.ACCOUNT_DELETED;
  }

  async deleteByAdmin(admin: AuthenticatedUser, id: string): Promise<string> {
    if (admin.id === id) {
      throw new ForbiddenException(UserMessages.CANNOT_MODIFY_SELF);
    }

    const target = await this.usersRepository.findProfile(id);

    if (!target) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (target.role === USER_ROLE.ADMIN) {
      throw new ForbiddenException(UserMessages.CANNOT_MODIFY_ADMIN);
    }

    await this.cleanup.beforeDelete(id, target.email);

    if (!(await this.usersRepository.anonymize(id))) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.ACCOUNT_DELETED,
      actorId: admin.id,
      targetUserId: id,
      metadata: { by: 'ADMIN' },
    });

    try {
      await this.authTokenService.revokeAllForUser(id);
    } catch (err) {
      this.logger.error(`Failed to revoke sessions of user ${id}`, err);
    }

    await this.cleanup.afterDelete(id);

    return UserMessages.ACCOUNT_DELETED;
  }
}
