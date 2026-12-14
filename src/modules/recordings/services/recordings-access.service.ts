import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { RecordingMessages } from '../../../common/constants/messages.constant';
import { PARTICIPANT_STATUS } from '../../../common/constants/participants.constant';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';
import {
  OPEN_RECORDING_STATUSES,
  RECORDING_STATUS,
} from '../../../common/constants/recordings.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { RecordingStorageService } from '../../../infrastructure/storage/recording-storage.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { MeetingsService } from '../../meetings/meetings.service';
import { ParticipantsService } from '../../participants/participants.service';
import type { Viewer } from '../helpers/recordings.types';
import { downloadFilename, toRecordingView } from '../helpers/recordings.utils';
import { RecordingsRepository } from '../recordings.repository';
import type { Recording } from '../schemas/recording.schema';

@Injectable()
export class RecordingsAccessService {
  private readonly logger = new Logger(RecordingsAccessService.name);

  constructor(
    private readonly repository: RecordingsRepository,
    private readonly storage: RecordingStorageService,
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async listMine(
    hostId: string,
    pagination: PaginationParams,
    status?: RecordingStatus,
  ) {
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findManyForHost(hostId, status, skip, take),
      this.repository.countManyForHost(hostId, status),
    ]);

    return buildPaginatedResult(
      items.map((item) => toRecordingView(item, 'HOST')),
      total,
      pagination,
    );
  }

  async listForMeeting(
    userId: string,
    meetingId: string,
    pagination: PaginationParams,
  ) {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    const isHost = meeting.hostId === userId;

    if (!isHost && !(await this.wasAdmitted(meetingId, userId))) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    const scope = isHost ? 'ALL' : 'SHARED';
    const viewer: Viewer = isHost ? 'HOST' : 'PARTICIPANT';
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findManyForMeeting(meetingId, scope, skip, take),
      this.repository.countManyForMeeting(meetingId, scope),
    ]);

    return buildPaginatedResult(
      items.map((item) => toRecordingView(item, viewer)),
      total,
      pagination,
    );
  }

  async get(userId: string, id: string) {
    const { recording, viewer } = await this.resolve(userId, id);

    return toRecordingView(recording, viewer);
  }

  async download(userId: string, id: string, inline: boolean) {
    const { recording } = await this.resolve(userId, id);

    if (recording.status !== RECORDING_STATUS.COMPLETED) {
      throw new ConflictException(RecordingMessages.NOT_READY);
    }

    const meeting = await this.meetingsService.findRecordById(
      recording.meetingId,
    );

    try {
      const link = await this.storage.presignDownload(recording.fileKey, {
        filename: downloadFilename(meeting?.title, recording.createdAt),
        inline,
      });

      await this.activity.record({
        action: ACTIVITY_ACTION.RECORDING_DOWNLOAD_LINK_ISSUED,
        actorId: userId,
        meetingId: recording.meetingId,
        entityId: id,
        metadata: { inline },
      });

      this.logger.log(`Download link for recording ${id} issued to ${userId}`);

      return link;
    } catch (err) {
      this.logger.error(`Failed to presign recording ${id}`, err);
      throw new ServiceUnavailableException(
        RecordingMessages.DOWNLOAD_UNAVAILABLE,
      );
    }
  }

  async setShared(hostId: string, id: string, shared: boolean) {
    const updated = await this.repository.setShared(id, hostId, shared);

    if (!updated) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.RECORDING_SHARING_CHANGED,
      actorId: hostId,
      meetingId: updated.meetingId,
      entityId: id,
      metadata: { shared },
    });

    return toRecordingView(updated, 'HOST');
  }

  async remove(hostId: string, id: string): Promise<{ deleted: true }> {
    const recording = await this.repository.findById(id);

    if (!recording || recording.hostId !== hostId) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    return this.purge(recording, hostId, false);
  }

  async removeByAdmin(adminId: string, id: string): Promise<{ deleted: true }> {
    const recording = await this.repository.findById(id);

    if (!recording) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    return this.purge(recording, adminId, true);
  }

  private async purge(
    recording: Recording,
    actorId: string,
    byAdmin: boolean,
  ): Promise<{ deleted: true }> {
    if (recording.status === RECORDING_STATUS.DELETED) {
      return { deleted: true };
    }

    if (OPEN_RECORDING_STATUSES.includes(recording.status)) {
      throw new ConflictException(RecordingMessages.STILL_OPEN);
    }

    try {
      await this.storage.delete(recording.fileKey);
    } catch (err) {
      this.logger.error(
        `Failed to delete recording file ${recording._id}`,
        err,
      );
      throw new ServiceUnavailableException(RecordingMessages.DELETE_FAILED);
    }

    if (await this.repository.markDeleted(recording._id)) {
      await this.activity.record({
        action: ACTIVITY_ACTION.RECORDING_DELETED,
        actorId,
        meetingId: recording.meetingId,
        entityId: recording._id,
        metadata: byAdmin ? { by: 'ADMIN', hostId: recording.hostId } : {},
      });
    }

    return { deleted: true };
  }

  private async resolve(
    userId: string,
    id: string,
  ): Promise<{ recording: Recording; viewer: Viewer }> {
    const recording = await this.repository.findById(id);

    if (!recording || recording.status === RECORDING_STATUS.DELETED) {
      throw new NotFoundException(RecordingMessages.NOT_FOUND);
    }

    if (recording.hostId === userId) {
      return { recording, viewer: 'HOST' };
    }

    if (
      recording.shared &&
      recording.status === RECORDING_STATUS.COMPLETED &&
      (await this.wasAdmitted(recording.meetingId, userId))
    ) {
      return { recording, viewer: 'PARTICIPANT' };
    }

    throw new NotFoundException(RecordingMessages.NOT_FOUND);
  }

  private async wasAdmitted(
    meetingId: string,
    userId: string,
  ): Promise<boolean> {
    const entry = await this.participantsService.findEntry(meetingId, userId);

    return (
      entry !== null &&
      entry.admittedAt != null &&
      entry.status !== PARTICIPANT_STATUS.REMOVED &&
      entry.status !== PARTICIPANT_STATUS.DENIED
    );
  }
}
