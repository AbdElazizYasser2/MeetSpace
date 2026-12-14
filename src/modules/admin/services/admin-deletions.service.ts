import { Injectable } from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import { AccountCleanupService } from '../../account-cleanup/account-cleanup.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';

@Injectable()
export class AdminDeletionsService {
  constructor(
    private readonly cleanup: AccountCleanupService,
    private readonly activity: ActivityRecorderService,
  ) {}

  list(pagination: PaginationParams, stuckOnly: boolean) {
    return this.cleanup.listPending(stuckOnly, pagination);
  }

  async retry(adminId: string, userId: string) {
    await this.cleanup.retry(userId);

    await this.activity.record({
      action: ACTIVITY_ACTION.ACCOUNT_DELETION_RETRIED,
      actorId: adminId,
      targetUserId: userId,
    });

    return { queued: true };
  }
}
