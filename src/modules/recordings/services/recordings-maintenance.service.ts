import { Injectable, Logger } from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import {
  OPEN_RECORDING_STATUSES,
  RECORDING_STATUS,
} from '../../../common/constants/recordings.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';
import { RecordingStorageService } from '../../../infrastructure/storage/recording-storage.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { MeetingsService } from '../../meetings/meetings.service';
import {
  BATCH_SIZE,
  STALE_AFTER_MS,
  START_TIMEOUT_MS,
} from '../helpers/recordings.constants';
import { RecordingsRepository } from '../recordings.repository';
import { RecordingsControlService } from './recordings-control.service';
import { RecordingsEgressService } from './recordings-egress.service';

@Injectable()
export class RecordingsMaintenanceService {
  private readonly logger = new Logger(RecordingsMaintenanceService.name);

  constructor(
    private readonly repository: RecordingsRepository,
    private readonly storage: RecordingStorageService,
    private readonly livekit: LivekitService,
    private readonly egress: RecordingsEgressService,
    private readonly control: RecordingsControlService,
    private readonly meetingsService: MeetingsService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async reconcile(): Promise<void> {
    if (!this.livekit.isConfigured()) {
      return;
    }

    const now = Date.now();

    const unstarted = await this.repository.findStartingWithoutEgress(
      new Date(now - START_TIMEOUT_MS),
      BATCH_SIZE,
    );

    for (const recording of unstarted) {
      await this.safely(recording._id, () =>
        this.egress.failUnstarted(recording),
      );
    }

    const stale = await this.repository.findStaleOpen(
      new Date(now - STALE_AFTER_MS),
      BATCH_SIZE,
    );

    for (const recording of stale) {
      await this.safely(recording._id, async () => {
        const live = await this.livekit.getEgressStatus(
          recording.egressId as string,
        );

        if (live === null) {
          await this.egress.settleFromStorage(recording);
          return;
        }

        if (
          live === 'ACTIVE' &&
          recording.status === RECORDING_STATUS.STARTING
        ) {
          if (await this.repository.markActive(recording._id, new Date())) {
            this.events.emit({
              type: 'recording.state.changed',
              meetingId: recording.meetingId,
              recording: true,
              status: RECORDING_STATUS.ACTIVE,
            });
          }
        }

        const meeting = await this.meetingsService.findRecordById(
          recording.meetingId,
        );

        if (!meeting || meeting.status !== MEETING_STATUS.LIVE) {
          await this.control.stopQuietly(recording.meetingId, 'MEETING_ENDED');
        }
      });
    }
  }

  async cleanup(): Promise<number> {
    if (!this.storage.isConfigured()) {
      return 0;
    }

    const expired = await this.repository.findExpired(new Date(), BATCH_SIZE);
    let deleted = 0;

    for (const recording of expired) {
      await this.safely(recording._id, async () => {
        await this.storage.delete(recording.fileKey);

        if (await this.repository.markDeleted(recording._id)) {
          deleted++;

          await this.activity.record({
            action: ACTIVITY_ACTION.RECORDING_EXPIRED,
            meetingId: recording.meetingId,
            entityId: recording._id,
          });
        }
      });
    }

    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} expired recordings`);
    }

    return deleted;
  }

  async purgeForHost(
    hostId: string,
  ): Promise<{ deleted: number; remaining: number }> {
    let deleted = 0;
    let remaining = 0;

    for (;;) {
      const batch = await this.repository.findManyForHost(
        hostId,
        undefined,
        remaining,
        BATCH_SIZE,
      );

      if (batch.length === 0) {
        break;
      }

      for (const recording of batch) {
        if (OPEN_RECORDING_STATUSES.includes(recording.status)) {
          remaining++;
          await this.control.stopQuietly(
            recording.meetingId,
            'ACCOUNT_DELETED',
          );
          continue;
        }

        await this.storage.delete(recording.fileKey);

        if (await this.repository.markDeleted(recording._id)) {
          deleted++;
        } else {
          remaining++;
        }
      }
    }

    return { deleted, remaining };
  }

  private async safely(id: string, step: () => Promise<void>): Promise<void> {
    try {
      await step();
    } catch (err) {
      this.logger.error(`Recording maintenance failed for ${id}`, err);
    }
  }
}
