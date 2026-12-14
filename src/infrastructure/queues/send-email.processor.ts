import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { MailService } from '../mail/mail.service';
import type { SendEmailPayload } from './send-email.queue';
import { SEND_EMAIL_QUEUE } from './send-email.queue';

@Processor(SEND_EMAIL_QUEUE)
export class SendEmailProcessor extends WorkerHost {
  private readonly logger = new Logger(SendEmailProcessor.name);

  constructor(private readonly mails: MailService) {
    super();
  }

  async process(job: Job<SendEmailPayload>): Promise<void> {
    await this.mails.send(job.data);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job) {
    this.logger.log(`Email job ${job.id} (${job.name}) sent to ${job.data.to}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, err: Error) {
    this.logger.error(`Email job ${job?.id} failed: ${err.message}`);
  }
}
