import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  ACCOUNT_CLEANUP_QUEUE,
  AccountCleanupJob,
  SWEEP_EVERY_MS,
  SWEEP_SCHEDULER_ID,
} from './account-cleanup.constants';

@Injectable()
export class AccountCleanupProducer implements OnModuleInit {
  private readonly logger = new Logger(AccountCleanupProducer.name);

  constructor(
    @InjectQueue(ACCOUNT_CLEANUP_QUEUE) private readonly queue: Queue,
  ) {}

  async onModuleInit() {
    try {
      await this.queue.upsertJobScheduler(
        SWEEP_SCHEDULER_ID,
        { every: SWEEP_EVERY_MS },
        {
          name: AccountCleanupJob.SWEEP,
          opts: { removeOnComplete: true, removeOnFail: 50 },
        },
      );
    } catch (err) {
      this.logger.error('Failed to register the account cleanup sweeper', err);
    }
  }

  async schedulePurge(userId: string): Promise<void> {
    await this.queue.add(
      AccountCleanupJob.PURGE,
      { userId },
      {
        jobId: `purge-${userId}`,
        attempts: 5,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }
}
