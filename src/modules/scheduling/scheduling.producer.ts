import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  HOUSEKEEPING_EVERY_MS,
  HOUSEKEEPING_SCHEDULER_ID,
  SCHEDULING_QUEUE,
  SERIES_GENERATE_EVERY_MS,
  SERIES_GENERATE_SCHEDULER_ID,
  SchedulingJob,
  TICK_EVERY_MS,
  TICK_SCHEDULER_ID,
} from './helpers/scheduling.constants';

@Injectable()
export class SchedulingProducer implements OnModuleInit {
  private readonly logger = new Logger(SchedulingProducer.name);

  constructor(@InjectQueue(SCHEDULING_QUEUE) private readonly queue: Queue) {}

  async onModuleInit() {
    const options = { removeOnComplete: true, removeOnFail: 50 };

    try {
      await this.queue.upsertJobScheduler(
        TICK_SCHEDULER_ID,
        { every: TICK_EVERY_MS },
        { name: SchedulingJob.TICK, opts: options },
      );

      await this.queue.upsertJobScheduler(
        HOUSEKEEPING_SCHEDULER_ID,
        { every: HOUSEKEEPING_EVERY_MS },
        { name: SchedulingJob.HOUSEKEEPING, opts: options },
      );

      await this.queue.upsertJobScheduler(
        SERIES_GENERATE_SCHEDULER_ID,
        { every: SERIES_GENERATE_EVERY_MS },
        { name: SchedulingJob.SERIES_GENERATE, opts: options },
      );
    } catch (err) {
      this.logger.error('Failed to register the scheduling jobs', err);
    }
  }
}
