import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  ACCOUNT_CLEANUP_QUEUE,
  AccountCleanupJob,
} from './account-cleanup.constants';
import { AccountCleanupService } from './account-cleanup.service';

@Processor(ACCOUNT_CLEANUP_QUEUE)
export class AccountCleanupProcessor extends WorkerHost {
  constructor(private readonly cleanup: AccountCleanupService) {
    super();
  }

  async process(job: Job<{ userId?: string }>): Promise<void> {
    switch (job.name) {
      case AccountCleanupJob.PURGE:
        if (job.data.userId) {
          await this.cleanup.purge(job.data.userId);
        }
        return;
      case AccountCleanupJob.SWEEP:
        await this.cleanup.sweep();
        return;
    }
  }
}
