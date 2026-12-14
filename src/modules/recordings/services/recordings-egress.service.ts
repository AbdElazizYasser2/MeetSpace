import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';
import { RECORDING_STATUS } from '../../../common/constants/recordings.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { RecordingStorageService } from '../../../infrastructure/storage/recording-storage.service';
import { DEFAULT_RETENTION_DAYS } from '../helpers/recordings.constants';
import type { EgressEventInfo } from '../helpers/recordings.types';
import { RecordingsRepository } from '../recordings.repository';
import type { Recording } from '../schemas/recording.schema';
import { RecordingsMailService } from './recordings-mail.service';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class RecordingsEgressService {
  private readonly logger = new Logger(RecordingsEgressService.name);
  private readonly retentionMs: number;

  constructor(
    private readonly repository: RecordingsRepository,
    private readonly storage: RecordingStorageService,
    private readonly events: DomainEventsService,
    private readonly mail: RecordingsMailService,
    config: ConfigService,
  ) {
    this.retentionMs =
      (Number(config.get('RECORDING_RETENTION_DAYS')) ||
        DEFAULT_RETENTION_DAYS) * DAY_MS;
  }

  async handle(info: EgressEventInfo, at: Date): Promise<void> {
    const recording = await this.repository.findByEgressId(info.egressId);

    if (!recording) {
      return;
    }

    switch (info.status) {
      case 'EGRESS_ACTIVE':
        if (await this.repository.markActive(recording._id, at)) {
          this.emitState(recording.meetingId, true, RECORDING_STATUS.ACTIVE);
        }
        return;

      case 'EGRESS_COMPLETE':
      case 'EGRESS_LIMIT_REACHED':
        await this.complete(
          recording,
          info.sizeBytes,
          info.durationSeconds,
          at,
          info.status === 'EGRESS_LIMIT_REACHED' ? 'LIMIT_REACHED' : null,
        );
        return;

      case 'EGRESS_FAILED':
        await this.fail(
          recording,
          RECORDING_STATUS.FAILED,
          'FAILED',
          info.error,
          at,
        );
        return;

      case 'EGRESS_ABORTED':
        await this.fail(
          recording,
          RECORDING_STATUS.ABORTED,
          'ABORTED',
          info.error,
          at,
        );
        return;

      default:
        return;
    }
  }

  async settleFromStorage(recording: Recording): Promise<void> {
    const head = await this.storage.head(recording.fileKey);
    const at = new Date();

    if (head && head.sizeBytes > 0) {
      await this.complete(recording, head.sizeBytes, null, at, null);
    } else {
      await this.fail(
        recording,
        RECORDING_STATUS.FAILED,
        'FAILED',
        'No file in storage',
        at,
      );
    }
  }

  async failUnstarted(recording: Recording): Promise<void> {
    await this.fail(
      recording,
      RECORDING_STATUS.FAILED,
      'START_TIMEOUT',
      'The egress request never reached LiveKit',
      new Date(),
    );
  }

  private async complete(
    recording: Recording,
    sizeBytes: number | null,
    durationSeconds: number | null,
    at: Date,
    reason: string | null,
  ): Promise<void> {
    let size = sizeBytes && sizeBytes > 0 ? sizeBytes : null;

    if (size === null) {
      size = (await this.storage.head(recording.fileKey))?.sizeBytes ?? null;
    }

    if (!size) {
      await this.fail(
        recording,
        RECORDING_STATUS.FAILED,
        'FAILED',
        'No file in storage',
        at,
      );
      return;
    }

    const won = await this.repository.finalize(recording._id, {
      status: RECORDING_STATUS.COMPLETED,
      endedAt: at,
      endReason: reason ?? recording.endReason ?? 'MEETING_ENDED',
      sizeBytes: size,
      durationSeconds,
      expiresAt: new Date(at.getTime() + this.retentionMs),
    });

    if (won) {
      this.emitState(recording.meetingId, false, RECORDING_STATUS.COMPLETED);
      await this.mail.notifyReady(won);
    }
  }

  private async fail(
    recording: Recording,
    status: RecordingStatus,
    reason: string,
    error: string | null,
    at: Date,
  ): Promise<void> {
    const won = await this.repository.finalize(recording._id, {
      status,
      endedAt: at,
      endReason: reason,
      errorMessage: error?.slice(0, 500) ?? null,
    });

    if (won) {
      this.logger.warn(
        `Recording ${recording._id} ended as ${status}${error ? `: ${error}` : ''}`,
      );
      this.emitState(recording.meetingId, false, status);
    }
  }

  private emitState(
    meetingId: string,
    recording: boolean,
    status: RecordingStatus,
  ) {
    this.events.emit({
      type: 'recording.state.changed',
      meetingId,
      recording,
      status,
    });
  }
}
