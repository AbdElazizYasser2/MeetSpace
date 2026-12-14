import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  MEETING_LIFECYCLE_QUEUE,
  MeetingLifecycleJob,
  SWEEP_EVERY_MS,
  SWEEP_SCHEDULER_ID,
} from './helpers/meetings.constants';

@Injectable()
export class MeetingsProducer implements OnModuleInit {
  private readonly logger = new Logger(MeetingsProducer.name);

  constructor(
    @InjectQueue(MEETING_LIFECYCLE_QUEUE) private readonly queue: Queue,
  ) {}

  async onModuleInit() {
    try {
      await this.queue.upsertJobScheduler(
        SWEEP_SCHEDULER_ID,
        { every: SWEEP_EVERY_MS },
        {
          name: MeetingLifecycleJob.SWEEP,
          opts: { removeOnComplete: true, removeOnFail: 50 },
        },
      );
    } catch (err) {
      this.logger.error('Failed to register the meeting sweeper', err);
    }
  }
}
