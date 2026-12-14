import { Injectable, Logger } from '@nestjs/common';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import { BATCH_SIZE, REMINDER_LEAD_MS } from '../helpers/scheduling.constants';
import { SchedulingRepository } from '../scheduling.repository';
import { SchedulingMailService } from './scheduling-mail.service';

@Injectable()
export class SchedulingRemindersService {
  private readonly logger = new Logger(SchedulingRemindersService.name);

  constructor(
    private readonly repository: SchedulingRepository,
    private readonly mail: SchedulingMailService,
  ) {}

  async run(): Promise<number> {
    const now = new Date();
    const meetings = await this.repository.findMeetingsToRemind(
      now,
      new Date(now.getTime() + REMINDER_LEAD_MS),
      BATCH_SIZE,
    );

    let sent = 0;

    for (const meeting of meetings) {
      try {
        sent += await this.remind(meeting);
      } catch (err) {
        this.logger.error(
          `Failed to send reminders of meeting ${meeting._id}`,
          err,
        );
      }
    }

    if (sent > 0) {
      this.logger.log(`Sent ${sent} meeting reminders`);
    }

    return sent;
  }

  private async remind(meeting: Meeting): Promise<number> {
    const host = await this.repository.findHost(meeting.hostId);

    if (!host) {
      return 0;
    }

    const context = {
      meeting,
      hostName: `${host.firstName} ${host.lastName}`,
      timezone: host.timezone,
    };

    let sent = 0;

    if (await this.repository.claimHostReminder(meeting._id)) {
      if (await this.mail.sendReminder(host.email, context, true)) {
        sent++;
      } else {
        await this.repository.releaseHostReminder(meeting._id);
      }
    }

    const invitations = await this.repository.findInvitationsToRemind(
      meeting._id,
    );

    for (const invitation of invitations) {
      if (!(await this.repository.claimInvitationReminder(invitation._id))) {
        continue;
      }

      if (await this.mail.sendReminder(invitation.email, context, false)) {
        sent++;
      } else {
        await this.repository.releaseInvitationReminder(invitation._id);
      }
    }

    return sent;
  }
}
