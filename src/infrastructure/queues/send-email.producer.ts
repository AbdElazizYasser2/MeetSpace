import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { SendEmailPayload } from './send-email.queue';
import {
  SEND_EMAIL_QUEUE,
  SendEmailJob,
  sendEmailJobOptions,
} from './send-email.queue';

@Injectable()
export class SendEmailProducer {
  constructor(@InjectQueue(SEND_EMAIL_QUEUE) private readonly queue: Queue) {}

  async send(name: SendEmailJob, payload: SendEmailPayload) {
    return this.queue.add(name, payload, sendEmailJobOptions);
  }

  async sendDelayed(
    name: SendEmailJob,
    payload: SendEmailPayload,
    delayMs: number,
  ) {
    return this.queue.add(name, payload, {
      ...sendEmailJobOptions,
      delay: delayMs,
    });
  }
}
