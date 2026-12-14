import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { meetingCancelledTemplate } from '../../../infrastructure/mail/templates/meeting-cancelled.template';
import { meetingReminderTemplate } from '../../../infrastructure/mail/templates/meeting-reminder.template';
import { meetingRescheduledTemplate } from '../../../infrastructure/mail/templates/meeting-rescheduled.template';
import { seriesCancelledTemplate } from '../../../infrastructure/mail/templates/series-cancelled.template';
import { seriesInvitationTemplate } from '../../../infrastructure/mail/templates/series-invitation.template';
import { seriesRescheduledTemplate } from '../../../infrastructure/mail/templates/series-rescheduled.template';
import { SendEmailProducer } from '../../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../../infrastructure/queues/send-email.queue';
import type { MeetingMailContext } from '../helpers/scheduling.types';
import { toSubject } from '../helpers/scheduling.utils';

@Injectable()
export class SchedulingMailService {
  private readonly logger = new Logger(SchedulingMailService.name);
  private readonly baseUrl: string | null;

  constructor(
    private readonly emailProducer: SendEmailProducer,
    config: ConfigService,
  ) {
    this.baseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  sendReminder(
    to: string,
    context: MeetingMailContext,
    isHost: boolean,
  ): Promise<boolean> {
    const { meeting, hostName, timezone } = context;

    if (!meeting.scheduledStartAt) {
      return Promise.resolve(false);
    }

    return this.deliver(
      SendEmailJob.MEETING_REMINDER,
      to,
      toSubject(`Starting soon: ${meeting.title}`),
      (joinUrl) =>
        meetingReminderTemplate({
          title: meeting.title,
          hostName,
          startsAt: meeting.scheduledStartAt as Date,
          timezone,
          joinUrl,
          isHost,
        }),
      meeting.code,
    );
  }

  sendRescheduled(to: string, context: MeetingMailContext): Promise<boolean> {
    const { meeting, hostName, timezone } = context;

    return this.deliver(
      SendEmailJob.MEETING_RESCHEDULED,
      to,
      toSubject(`Time changed: ${meeting.title}`),
      (joinUrl) =>
        meetingRescheduledTemplate({
          title: meeting.title,
          hostName,
          startsAt: meeting.scheduledStartAt,
          timezone,
          joinUrl,
        }),
      meeting.code,
    );
  }

  sendCancelled(to: string, context: MeetingMailContext): Promise<boolean> {
    const { meeting, hostName, timezone } = context;

    return this.deliver(
      SendEmailJob.MEETING_CANCELLED,
      to,
      toSubject(`Cancelled: ${meeting.title}`),
      () =>
        meetingCancelledTemplate({
          title: meeting.title,
          hostName,
          wasScheduledFor: meeting.scheduledStartAt,
          timezone,
        }),
      meeting.code,
    );
  }

  sendSeriesInvitation(
    to: string,
    data: {
      hostName: string;
      title: string;
      summary: string;
      message: string | null;
      nextStartsAt: Date | null;
      timezone: string;
      nextCode: string | null;
    },
  ): Promise<boolean> {
    return this.queueRaw(
      SendEmailJob.SERIES_INVITATION,
      to,
      toSubject(`${data.hostName} invited you to "${data.title}" (recurring)`),
      (joinUrl) =>
        seriesInvitationTemplate({
          hostName: data.hostName,
          title: data.title,
          summary: data.summary,
          message: data.message,
          nextStartsAt: data.nextStartsAt,
          timezone: data.timezone,
          nextJoinUrl: joinUrl,
        }),
      data.nextCode,
    );
  }

  sendSeriesRescheduled(
    to: string,
    data: {
      hostName: string;
      title: string;
      summary: string;
      nextStartsAt: Date | null;
      timezone: string;
      nextCode: string | null;
    },
  ): Promise<boolean> {
    return this.queueRaw(
      SendEmailJob.SERIES_RESCHEDULED,
      to,
      toSubject(`Time changed: ${data.title} (recurring)`),
      (joinUrl) =>
        seriesRescheduledTemplate({
          hostName: data.hostName,
          title: data.title,
          summary: data.summary,
          nextStartsAt: data.nextStartsAt,
          timezone: data.timezone,
          nextJoinUrl: joinUrl,
        }),
      data.nextCode,
    );
  }

  sendSeriesCancelled(
    to: string,
    data: { hostName: string; title: string; summary: string },
  ): Promise<boolean> {
    return this.queueRaw(
      SendEmailJob.SERIES_CANCELLED,
      to,
      toSubject(`Cancelled: ${data.title} (recurring)`),
      () => seriesCancelledTemplate(data),
      null,
    );
  }

  private async queueRaw(
    job: SendEmailJob,
    to: string,
    subject: string,
    html: (joinUrl: string | null) => string,
    code: string | null,
  ): Promise<boolean> {
    try {
      await this.emailProducer.send(job, {
        to,
        subject,
        html: html(
          code && this.baseUrl ? `${this.baseUrl}/join/${code}` : null,
        ),
      });

      return true;
    } catch (err) {
      this.logger.error(`Failed to queue ${job} email`, err);
      return false;
    }
  }

  private async deliver(
    job: SendEmailJob,
    to: string,
    subject: string,
    html: (joinUrl: string) => string,
    code: string,
  ): Promise<boolean> {
    if (!this.baseUrl) {
      this.logger.error('FRONTEND_URL is not configured');
      return false;
    }

    try {
      await this.emailProducer.send(job, {
        to,
        subject,
        html: html(`${this.baseUrl}/join/${code}`),
      });

      return true;
    } catch (err) {
      this.logger.error(`Failed to queue ${job} email`, err);
      return false;
    }
  }
}
