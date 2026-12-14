import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { RecordingMessages } from '../../../common/constants/messages.constant';

import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../../common/constants/participants.constant';
import { RECORDING_STATUS } from '../../../common/constants/recordings.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';
import { RecordingStorageService } from '../../../infrastructure/storage/recording-storage.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { MeetingsService } from '../../meetings/meetings.service';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import { ParticipantsService } from '../../participants/participants.service';

import {
  MAX_STORED_PER_HOST,
  fileKeyFor,
} from '../helpers/recordings.constants';

import { toRecordingView } from '../helpers/recordings.utils';
import { RecordingsRepository } from '../recordings.repository';
import type { Recording } from '../schemas/recording.schema';

@Injectable()
export class RecordingsControlService implements OnModuleInit {
  private readonly logger = new Logger(RecordingsControlService.name);

  constructor(
    private readonly repository: RecordingsRepository,
    private readonly storage: RecordingStorageService,
    private readonly livekit: LivekitService,
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  onModuleInit() {
    this.events.listen('meeting.closed', async ({ meetingId }) => {
      await this.stopQuietly(meetingId, 'MEETING_ENDED');
    });

    this.events.listen(
      'meeting.settings.changed',
      async ({ meetingId, actorId, recordingAllowed }) => {
        if (
          !recordingAllowed &&
          (await this.stopQuietly(meetingId, 'RECORDING_DISABLED'))
        ) {
          await this.activity.record({
            action: ACTIVITY_ACTION.RECORDING_STOPPED,
            actorId,
            meetingId,
            metadata: { reason: 'RECORDING_DISABLED' },
          });
        }
      },
    );
  }

  async start(userId: string, meetingId: string) {
    if (!this.storage.isConfigured() || !this.livekit.isConfigured()) {
      throw new ServiceUnavailableException(RecordingMessages.NOT_CONFIGURED);
    }

    const meeting = await this.loadMeeting(meetingId);

    if (meeting.status !== MEETING_STATUS.LIVE) {
      throw new ConflictException(RecordingMessages.NOT_LIVE);
    }

    await this.assertModerator(meeting, userId);

    if (!meeting.settings.recordingAllowed) {
      throw new ForbiddenException(RecordingMessages.NOT_ALLOWED);
    }

    if (
      (await this.repository.countStoredByHost(meeting.hostId)) >=
      MAX_STORED_PER_HOST
    ) {
      throw new ConflictException(RecordingMessages.LIMIT_REACHED);
    }

    const id = randomUUID();
    const fileKey = fileKeyFor(meeting._id, id);

    const recording = await this.repository.insertStarting({
      id,
      meetingId: meeting._id,
      hostId: meeting.hostId,
      startedBy: userId,
      fileKey,
    });

    if (!recording) {
      throw new ConflictException(RecordingMessages.ALREADY_RECORDING);
    }

    this.emitState(meeting._id, true, RECORDING_STATUS.STARTING);

    try {
      const { egressId } = await this.livekit.startRoomRecording(
        meeting._id,
        fileKey,
        this.storage.egressSettings(),
      );

      if (!(await this.repository.attachEgress(id, egressId))) {
        await this.livekit.stopEgress(egressId).catch(() => undefined);
      }
    } catch (err) {
      this.logger.error(`Failed to start recording ${id}`, err);

      await this.repository.finalize(id, {
        status: RECORDING_STATUS.FAILED,
        endedAt: new Date(),
        endReason: 'FAILED',
        errorMessage:
          err instanceof Error ? err.message.slice(0, 500) : 'start failed',
      });
      this.emitState(meeting._id, false, RECORDING_STATUS.FAILED);

      throw new ServiceUnavailableException(RecordingMessages.START_FAILED);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.RECORDING_STARTED,
      actorId: userId,
      meetingId: meeting._id,
      entityId: id,
    });

    const current = await this.repository.findById(id);

    return toRecordingView(current ?? recording, 'HOST');
  }

  async stop(userId: string, meetingId: string) {
    const meeting = await this.loadMeeting(meetingId);

    await this.assertModerator(meeting, userId);

    const recording = await this.repository.findActiveByMeeting(meetingId);

    if (!recording) {
      throw new ConflictException(RecordingMessages.NOT_RECORDING);
    }

    if (!recording.egressId) {
      throw new ConflictException(RecordingMessages.STILL_STARTING);
    }

    try {
      await this.requestStop(recording, 'STOPPED');
    } catch (err) {
      const stillRunning = await this.livekit
        .getEgressStatus(recording.egressId)
        .catch(() => 'ACTIVE' as const);

      if (stillRunning !== null) {
        this.logger.error(`Failed to stop recording ${recording._id}`, err);
        throw new ServiceUnavailableException(RecordingMessages.STOP_FAILED);
      }
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.RECORDING_STOPPED,
      actorId: userId,
      meetingId,
      entityId: recording._id,
    });

    const current = await this.repository.findById(recording._id);

    return toRecordingView(current ?? recording, 'HOST');
  }

  async stopQuietly(meetingId: string, reason: string): Promise<boolean> {
    const recording = await this.repository.findActiveByMeeting(meetingId);

    if (!recording?.egressId) {
      return false;
    }

    try {
      await this.requestStop(recording, reason);

      return true;
    } catch (err) {
      this.logger.warn(
        `Could not stop recording ${recording._id}: ${String(err)}`,
      );

      return false;
    }
  }

  async current(userId: string, meetingId: string) {
    const meeting = await this.loadMeeting(meetingId);

    if (meeting.hostId !== userId) {
      const entry = await this.participantsService.findEntry(meetingId, userId);

      if (entry?.status !== PARTICIPANT_STATUS.ADMITTED) {
        throw new NotFoundException(RecordingMessages.MEETING_NOT_FOUND);
      }
    }

    const active = await this.repository.findActiveByMeeting(meetingId);

    return {
      recording: Boolean(active),
      status: active?.status ?? null,
      startedAt: active?.createdAt ?? null,
    };
  }

  async isActive(meetingId: string): Promise<boolean> {
    return Boolean(await this.repository.findActiveByMeeting(meetingId));
  }

  private async requestStop(
    recording: Recording,
    reason: string,
  ): Promise<void> {
    if (recording.status !== RECORDING_STATUS.STOPPING) {
      await this.repository.transition(
        recording._id,
        [RECORDING_STATUS.STARTING, RECORDING_STATUS.ACTIVE],
        { status: RECORDING_STATUS.STOPPING, endReason: reason },
      );
    }

    await this.livekit.stopEgress(recording.egressId as string);
  }

  private async loadMeeting(meetingId: string): Promise<Meeting> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(RecordingMessages.MEETING_NOT_FOUND);
    }

    return meeting;
  }

  private async assertModerator(
    meeting: Meeting,
    userId: string,
  ): Promise<void> {
    if (meeting.hostId === userId) {
      return;
    }

    const entry = await this.participantsService.findEntry(meeting._id, userId);

    if (!entry) {
      throw new NotFoundException(RecordingMessages.MEETING_NOT_FOUND);
    }

    if (
      entry.status !== PARTICIPANT_STATUS.ADMITTED ||
      entry.role !== PARTICIPANT_ROLE.CO_HOST
    ) {
      throw new ForbiddenException(RecordingMessages.NOT_MODERATOR);
    }
  }

  private emitState(
    meetingId: string,
    recording: boolean,
    status: (typeof RECORDING_STATUS)[keyof typeof RECORDING_STATUS],
  ) {
    this.events.emit({
      type: 'recording.state.changed',
      meetingId,
      recording,
      status,
    });
  }
}
