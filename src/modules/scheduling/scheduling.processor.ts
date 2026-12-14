import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  SCHEDULING_QUEUE,
  SchedulingJob,
} from './helpers/scheduling.constants';
import { SeriesGenerationService } from './series/services/series-generation.service';
import { SchedulingHousekeepingService } from './services/scheduling-housekeeping.service';
import { SchedulingNotificationsService } from './services/scheduling-notifications.service';
import { SchedulingRemindersService } from './services/scheduling-reminders.service';

@Processor(SCHEDULING_QUEUE)
export class SchedulingProcessor extends WorkerHost {
  private readonly logger = new Logger(SchedulingProcessor.name);

  constructor(
    private readonly reminders: SchedulingRemindersService,
    private readonly notifications: SchedulingNotificationsService,
    private readonly housekeeping: SchedulingHousekeepingService,
    private readonly series: SeriesGenerationService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case SchedulingJob.TICK:
        await this.safely('reminders', () => this.reminders.run());
        await this.safely('notifications', () => this.notifications.run());
        return;
      case SchedulingJob.HOUSEKEEPING:
        await this.safely('housekeeping', () => this.housekeeping.run());
        await this.safely('series-completion', () =>
          this.series.completeFinished(),
        );
        return;
      case SchedulingJob.SERIES_GENERATE:
        await this.safely('series-generation', () => this.series.run());
        return;
    }
  }

  private async safely(name: string, step: () => Promise<unknown>) {
    try {
      await step();
    } catch (err) {
      this.logger.error(`Scheduling step "${name}" failed`, err);
    }
  }
}
