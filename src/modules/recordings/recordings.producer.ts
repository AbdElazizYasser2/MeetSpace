import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  CLEANUP_EVERY_MS,
  CLEANUP_SCHEDULER_ID,
  RECONCILE_EVERY_MS,
  RECONCILE_SCHEDULER_ID,
  RECORDINGS_QUEUE,
  RecordingsJob,
} from './helpers/recordings.constants';

@Injectable()
export class RecordingsProducer implements OnModuleInit {
  private readonly logger = new Logger(RecordingsProducer.name);

  constructor(@InjectQueue(RECORDINGS_QUEUE) private readonly queue: Queue) {}

  async onModuleInit() {
    const options = { removeOnComplete: true, removeOnFail: 50 };

    try {
      await this.queue.upsertJobScheduler(
        RECONCILE_SCHEDULER_ID,
        { every: RECONCILE_EVERY_MS },
        { name: RecordingsJob.RECONCILE, opts: options },
      );

      await this.queue.upsertJobScheduler(
        CLEANUP_SCHEDULER_ID,
        { every: CLEANUP_EVERY_MS },
        { name: RecordingsJob.CLEANUP, opts: options },
      );
    } catch (err) {
      this.logger.error('Failed to register the recording jobs', err);
    }
  }
}
