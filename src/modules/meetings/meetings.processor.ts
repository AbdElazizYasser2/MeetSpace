import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  MEETING_LIFECYCLE_QUEUE,
  MeetingLifecycleJob,
} from './helpers/meetings.constants';
import { MeetingsLifecycleService } from './services/meetings-lifecycle.service';

@Processor(MEETING_LIFECYCLE_QUEUE)
export class MeetingsProcessor extends WorkerHost {
  constructor(private readonly lifecycle: MeetingsLifecycleService) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case MeetingLifecycleJob.SWEEP:
        await this.lifecycle.sweep();
        return;
    }
  }
}
