import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  LIVEKIT_RECONCILE_QUEUE,
  LivekitReconcileJob,
  RECONCILE_EVERY_MS,
  RECONCILE_SCHEDULER_ID,
} from './helpers/webhooks.constants';

@Injectable()
export class LivekitReconcileProducer implements OnModuleInit {
  private readonly logger = new Logger(LivekitReconcileProducer.name);

  constructor(
    @InjectQueue(LIVEKIT_RECONCILE_QUEUE) private readonly queue: Queue,
  ) {}

  async onModuleInit() {
    try {
      await this.queue.upsertJobScheduler(
        RECONCILE_SCHEDULER_ID,
        { every: RECONCILE_EVERY_MS },
        {
          name: LivekitReconcileJob.RECONCILE,
          opts: { removeOnComplete: true, removeOnFail: 50 },
        },
      );
    } catch (err) {
      this.logger.error('Failed to register the LiveKit reconcile job', err);
    }
  }
}
