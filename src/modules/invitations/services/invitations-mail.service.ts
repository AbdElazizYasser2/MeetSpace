import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { meetingInvitationTemplate } from '../../../infrastructure/mail/templates/meeting-invitation.template';
import { SendEmailProducer } from '../../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../../infrastructure/queues/send-email.queue';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { HostIdentity } from '../helpers/invitations.types';
import { clip } from '../helpers/invitations.utils';
import type { Invitation } from '../schemas/invitation.schema';

@Injectable()
export class InvitationsMailService {
  private readonly logger = new Logger(InvitationsMailService.name);
  private readonly joinBaseUrl: string | null;

  constructor(
    private readonly emailProducer: SendEmailProducer,
    config: ConfigService,
  ) {
    this.joinBaseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  async deliver(
    invitation: Invitation,
    meeting: Meeting,
    host: HostIdentity,
  ): Promise<boolean> {
    if (!this.joinBaseUrl) {
      this.logger.error('FRONTEND_URL is not configured');
      return false;
    }

    const hostName = `${host.firstName} ${host.lastName}`;

    try {
      await this.emailProducer.send(SendEmailJob.MEETING_INVITATION, {
        to: invitation.email,
        subject: clip(
          `${hostName} invited you to "${meeting.title}"`,
          200,
        ).replace(/[\r\n]+/g, ' '),
        html: meetingInvitationTemplate({
          hostName,
          title: meeting.title,
          message: invitation.message,
          startsAt: meeting.scheduledStartAt,
          timezone: host.timezone,
          joinUrl: `${this.joinBaseUrl}/join/${meeting.code}`,
        }),
      });

      return true;
    } catch (err) {
      this.logger.error(`Failed to queue invitation ${invitation._id}`, err);
      return false;
    }
  }
}
