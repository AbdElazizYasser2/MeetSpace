import { Injectable, Logger } from '@nestjs/common';
import {
  BATCH_SIZE,
  CLOSED_WINDOW_MS,
  INVITATION_RETENTION_MS,
  MISSED_GRACE_MS,
  UNSCHEDULED_TTL_MS,
} from '../helpers/scheduling.constants';
import { SchedulingRepository } from '../scheduling.repository';

@Injectable()
export class SchedulingHousekeepingService {
  private readonly logger = new Logger(SchedulingHousekeepingService.name);

  constructor(private readonly repository: SchedulingRepository) {}

  async run(): Promise<void> {
    const now = Date.now();

    const missed =
      (await this.repository.expireOverdue(new Date(now - MISSED_GRACE_MS))) +
      (await this.repository.expireUnscheduled(
        new Date(now - UNSCHEDULED_TTL_MS),
      ));

    const closedIds = await this.repository.findRecentlyClosedIds(
      new Date(now - CLOSED_WINDOW_MS),
      BATCH_SIZE,
    );
    const stamped = await this.repository.stampRetention(
      closedIds,
      new Date(now + INVITATION_RETENTION_MS),
    );

    if (missed > 0 || stamped > 0) {
      this.logger.log(
        `Housekeeping: ${missed} meetings marked missed, ${stamped} invitations scheduled for deletion`,
      );
    }
  }
}
