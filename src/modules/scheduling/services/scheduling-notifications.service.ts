import { Injectable, Logger } from '@nestjs/common';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import {
  BATCH_SIZE,
  CANCEL_LOOKBACK_MS,
  CHANGE_DEBOUNCE_MS,
} from '../helpers/scheduling.constants';
import { SchedulingRepository } from '../scheduling.repository';
import { SchedulingMailService } from './scheduling-mail.service';

@Injectable()
export class SchedulingNotificationsService {
  private readonly logger = new Logger(SchedulingNotificationsService.name);

  constructor(
    private readonly repository: SchedulingRepository,
    private readonly mail: SchedulingMailService,
  ) {}

  async run(): Promise<void> {
    await this.notifyRescheduled();
    await this.notifyCancelled();
  }

  private async notifyRescheduled(): Promise<void> {
    const meetings = await this.repository.findMeetingsWithPendingChange(
      new Date(Date.now() - CHANGE_DEBOUNCE_MS),
      BATCH_SIZE,
    );

    for (const meeting of meetings) {
      try {
        await this.rescheduled(meeting);
      } catch (err) {
        this.logger.error(`Failed to notify reschedule of ${meeting._id}`, err);
      }
    }
  }

  private async rescheduled(meeting: Meeting): Promise<void> {
    const version = meeting.scheduleVersion ?? 0;
    const host = await this.repository.findHost(meeting.hostId);
    let failed = 0;

    if (host) {
      const context = {
        meeting,
        hostName: `${host.firstName} ${host.lastName}`,
        timezone: host.timezone,
      };

      const invitations = await this.repository.findInvitationsToNotifyChange(
        meeting._id,
        version,
      );

      for (const invitation of invitations) {
        const previous = invitation.scheduleNotifiedVersion ?? 0;

        if (
          !(await this.repository.claimChangeNotice(invitation._id, version))
        ) {
          continue;
        }

        if (!(await this.mail.sendRescheduled(invitation.email, context))) {
          failed++;
          await this.repository.releaseChangeNotice(
            invitation._id,
            version,
            previous,
          );
        }
      }

      await this.repository.resetReminders(meeting._id);
    }

    if (failed === 0) {
      await this.repository.clearScheduleChange(meeting._id, version);
    }
  }

  private async notifyCancelled(): Promise<void> {
    const meetings = await this.repository.findCancelledToNotify(
      new Date(Date.now() - CANCEL_LOOKBACK_MS),
      BATCH_SIZE,
    );

    for (const meeting of meetings) {
      try {
        await this.cancelled(meeting);
      } catch (err) {
        this.logger.error(
          `Failed to notify cancellation of ${meeting._id}`,
          err,
        );
      }
    }
  }

  private async cancelled(meeting: Meeting): Promise<void> {
    const host = await this.repository.findHost(meeting.hostId);
    let failed = 0;

    if (host) {
      const context = {
        meeting,
        hostName: `${host.firstName} ${host.lastName}`,
        timezone: host.timezone,
      };

      const invitations = await this.repository.findInvitationsToNotifyCancel(
        meeting._id,
      );

      for (const invitation of invitations) {
        if (!(await this.repository.claimCancelNotice(invitation._id))) {
          continue;
        }

        if (!(await this.mail.sendCancelled(invitation.email, context))) {
          failed++;
          await this.repository.releaseCancelNotice(invitation._id);
        }
      }
    }

    if (failed === 0) {
      await this.repository.markCancelNotified(meeting._id);
    }
  }
}
