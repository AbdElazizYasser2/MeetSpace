import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { UserMessages } from '../../../common/constants/messages.constant';
import type { UserStatus } from '../../../common/constants/users.constant';
import {
  USER_ROLE,
  USER_STATUS,
} from '../../../common/constants/users.constant';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { AuthTokenService } from '../../auth/services/auth-token.service';
import type { AdminUsersFilter } from '../helpers/users.types';
import { toUserView } from '../helpers/users.utils';
import { UsersRepository } from '../users.repository';

@Injectable()
export class UsersAdminService {
  private readonly logger = new Logger(UsersAdminService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly authTokenService: AuthTokenService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async findAll(pagination: PaginationParams, filter?: AdminUsersFilter) {
    const params = {
      status: filter?.status,
      role: filter?.role,
      search: filter?.search,
    };
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.usersRepository.findMany(params, skip, take),
      this.usersRepository.countMany(params),
    ]);

    return buildPaginatedResult(items.map(toUserView), total, pagination);
  }

  async findOne(id: string) {
    const user = await this.usersRepository.findProfile(id);

    if (!user) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    return toUserView(user);
  }

  async setStatus(admin: AuthenticatedUser, id: string, status: UserStatus) {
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

    const updated = await this.usersRepository.setStatus(id, status);

    if (!updated) {
      throw new NotFoundException(UserMessages.NOT_FOUND);
    }

    if (status !== USER_STATUS.ACTIVE) {
      await this.authTokenService.revokeAllForUser(id);
    }

    if (target.status !== status) {
      await this.activity.record({
        action: ACTIVITY_ACTION.USER_STATUS_CHANGED,
        actorId: admin.id,
        targetUserId: id,
        metadata: { from: target.status, to: status },
      });
    }

    this.logger.log(`Admin ${admin.id} set user ${id} to ${status}`);

    return toUserView(updated);
  }
}
