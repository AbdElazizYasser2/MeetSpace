import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { recordingReadyTemplate } from '../../../infrastructure/mail/templates/recording-ready.template';
import { SendEmailProducer } from '../../../infrastructure/queues/send-email.producer';
import { SendEmailJob } from '../../../infrastructure/queues/send-email.queue';
import { MeetingsService } from '../../meetings/meetings.service';
import { RecordingsRepository } from '../recordings.repository';
import type { Recording } from '../schemas/recording.schema';

@Injectable()
export class RecordingsMailService {
  private readonly logger = new Logger(RecordingsMailService.name);
  private readonly baseUrl: string | null;

  constructor(
    private readonly repository: RecordingsRepository,
    private readonly meetingsService: MeetingsService,
    private readonly emailProducer: SendEmailProducer,
    config: ConfigService,
  ) {
    this.baseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  async notifyReady(recording: Recording): Promise<void> {
    if (!this.baseUrl) {
      return;
    }

    try {
      const [host, meeting] = await Promise.all([
        this.repository.findHost(recording.hostId),
        this.meetingsService.findRecordById(recording.meetingId),
      ]);

      if (!host || !meeting) {
        return;
      }

      await this.emailProducer.send(SendEmailJob.RECORDING_READY, {
        to: host.email,
        subject: `Recording ready: ${meeting.title}`
          .replace(/[\r\n]+/g, ' ')
          .slice(0, 200),
        html: recordingReadyTemplate({
          name: host.firstName,
          title: meeting.title,
          durationMinutes: recording.durationSeconds
            ? Math.max(1, Math.round(recording.durationSeconds / 60))
            : null,
          link: `${this.baseUrl}/recordings/${recording._id}`,
          deleteOn: recording.expiresAt,
        }),
      });
    } catch (err) {
      this.logger.error(
        `Failed to queue ready email for ${recording._id}`,
        err,
      );
    }
  }
}
