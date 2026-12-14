import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { UserMessages } from '../../../common/constants/messages.constant';
import { USER_ROLE } from '../../../common/constants/users.constant';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { AuthTokenService } from '../../auth/services/auth-token.service';
import { UsersService } from '../../users/users.service';
import { AdminRepository } from '../admin.repository';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly repository: AdminRepository,
    private readonly usersService: UsersService,
    private readonly authTokenService: AuthTokenService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async overview(id: string) {
    const [user, activity] = await Promise.all([
      this.usersService.findOne(id),
      this.repository.userActivity(id),
    ]);

    return {
      user,
      meetings: {
        hosted: activity.hostedByStatus,
        attended: activity.attendedMeetings,
        removedFromMeetings: activity.removedFromMeetings,
      },
      recordings: activity.recordings,
    };
  }

  async revokeSessions(admin: AuthenticatedUser, id: string) {
    await this.assertModifiable(admin, id);

    await this.authTokenService.revokeAllForUser(id);

    await this.activity.record({
      action: ACTIVITY_ACTION.USER_SESSIONS_REVOKED,
      actorId: admin.id,
      targetUserId: id,
    });

    return { revoked: true };
  }

  delete(admin: AuthenticatedUser, id: string) {
    return this.usersService.deleteByAdmin(admin, id);
  }

  private async assertModifiable(admin: AuthenticatedUser, id: string) {
    if (admin.id === id) {
      throw new ForbiddenException(UserMessages.CANNOT_MODIFY_SELF);
    }

    const target = await this.repository.findUserBasics(id);

    if (!target) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (target.role === USER_ROLE.ADMIN) {
      throw new ForbiddenException(UserMessages.CANNOT_MODIFY_ADMIN);
    }
  }
}
