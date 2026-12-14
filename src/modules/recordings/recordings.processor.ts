import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  RECORDINGS_QUEUE,
  RecordingsJob,
} from './helpers/recordings.constants';
import { RecordingsMaintenanceService } from './services/recordings-maintenance.service';

@Processor(RECORDINGS_QUEUE)
export class RecordingsProcessor extends WorkerHost {
  constructor(private readonly maintenance: RecordingsMaintenanceService) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case RecordingsJob.RECONCILE:
        await this.maintenance.reconcile();
        return;
      case RecordingsJob.CLEANUP:
        await this.maintenance.cleanup();
        return;
    }
  }
}
