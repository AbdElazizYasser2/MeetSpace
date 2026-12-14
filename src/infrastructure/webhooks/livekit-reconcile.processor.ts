import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  LIVEKIT_RECONCILE_QUEUE,
  LivekitReconcileJob,
} from './helpers/webhooks.constants';
import { LivekitReconcileService } from './services/livekit-reconcile.service';

@Processor(LIVEKIT_RECONCILE_QUEUE)
export class LivekitReconcileProcessor extends WorkerHost {
  constructor(private readonly reconcile: LivekitReconcileService) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case LivekitReconcileJob.RECONCILE:
        await this.reconcile.reconcile();
        return;
    }
  }
}
