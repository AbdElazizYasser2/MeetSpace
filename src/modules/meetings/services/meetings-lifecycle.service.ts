import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { MeetingMessages } from '../../../common/constants/messages.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';

import {
  MAX_LIVE_DURATION_MS,
  ROOM_EMPTY_TIMEOUT_SECONDS,
  STALE_BATCH_SIZE,
  UUID_PATTERN,
} from '../helpers/meetings.constants';

import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { MeetingsRepository } from '../meetings.repository';
import type { Meeting } from '../schemas/meeting.schema';

@Injectable()
export class MeetingsLifecycleService {
  private readonly logger = new Logger(MeetingsLifecycleService.name);

  constructor(
    private readonly meetingsRepository: MeetingsRepository,
    private readonly livekit: LivekitService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async start(hostId: string, id: string): Promise<Meeting> {
    const meeting = await this.meetingsRepository.findForHost(id, hostId);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    if (meeting.status === MEETING_STATUS.LIVE) {
      return meeting;
    }

    if (meeting.status !== MEETING_STATUS.SCHEDULED) {
      throw new ConflictException(MeetingMessages.INVALID_STATUS);
    }

    try {
      await this.livekit.createRoom(
        id,
        meeting.settings.maxParticipants,
        ROOM_EMPTY_TIMEOUT_SECONDS,
      );
    } catch (err) {
      this.logger.error(`Failed to create room for meeting ${id}`, err);
      throw new ServiceUnavailableException(MeetingMessages.MEDIA_UNAVAILABLE);
    }

    const started = await this.meetingsRepository.transition(
      id,
      hostId,
      MEETING_STATUS.SCHEDULED,
      { status: MEETING_STATUS.LIVE, startedAt: new Date() },
    );

    if (started) {
      await this.activity.record({
        action: ACTIVITY_ACTION.MEETING_STARTED,
        actorId: hostId,
        meetingId: id,
      });

      return started;
    }

    const current = await this.meetingsRepository.findForHost(id, hostId);

    if (current?.status === MEETING_STATUS.LIVE) {
      return current;
    }

    await this.deleteRoomQuietly(id);

    throw new ConflictException(MeetingMessages.STATE_CHANGED);
  }

  async end(hostId: string, id: string): Promise<Meeting> {
    const meeting = await this.meetingsRepository.findForHost(id, hostId);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    let ended = meeting;

    if (meeting.status === MEETING_STATUS.LIVE) {
      const result = await this.meetingsRepository.transition(
        id,
        hostId,
        MEETING_STATUS.LIVE,
        { status: MEETING_STATUS.ENDED, endedAt: new Date() },
      );

      if (result) {
        ended = result;

        await this.activity.record({
          action: ACTIVITY_ACTION.MEETING_ENDED,
          actorId: hostId,
          meetingId: id,
        });
      } else {
        const current = await this.meetingsRepository.findForHost(id, hostId);

        if (current?.status !== MEETING_STATUS.ENDED) {
          throw new ConflictException(MeetingMessages.STATE_CHANGED);
        }

        ended = current;
      }
    } else if (meeting.status !== MEETING_STATUS.ENDED) {
      throw new ConflictException(MeetingMessages.INVALID_STATUS);
    }

    this.events.emit({ type: 'meeting.closed', meetingId: id });

    try {
      await this.livekit.deleteRoom(id);
    } catch (err) {
      this.logger.error(`Failed to close room of meeting ${id}`, err);
      throw new ServiceUnavailableException(MeetingMessages.ROOM_CLOSE_FAILED);
    }

    return ended;
  }

  async sweep(): Promise<void> {
    const ended = await this.endStale();
    const closed = await this.closeOrphanRooms();

    if (ended > 0 || closed > 0) {
      this.logger.log(
        `Sweep: ended ${ended} stale meetings, closed ${closed} orphan rooms`,
      );
    }
  }

  async endFromWebhook(id: string, endedAt: Date): Promise<boolean> {
    const ended = await this.meetingsRepository.transition(
      id,
      null,
      MEETING_STATUS.LIVE,
      { status: MEETING_STATUS.ENDED, endedAt },
    );

    if (ended) {
      await this.activity.record({
        action: ACTIVITY_ACTION.MEETING_ENDED,
        meetingId: id,
        metadata: { reason: 'ROOM_FINISHED' },
      });
    }

    return ended !== null;
  }

  async endByAdmin(adminId: string, id: string): Promise<Meeting> {
    const meeting = await this.meetingsRepository.findById(id);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    let ended = meeting;

    if (meeting.status === MEETING_STATUS.LIVE) {
      const result = await this.meetingsRepository.transition(
        id,
        null,
        MEETING_STATUS.LIVE,
        { status: MEETING_STATUS.ENDED, endedAt: new Date() },
      );

      if (result) {
        ended = result;

        await this.activity.record({
          action: ACTIVITY_ACTION.MEETING_FORCE_ENDED,
          actorId: adminId,
          meetingId: id,
          metadata: { by: 'ADMIN', hostId: meeting.hostId },
        });
      } else {
        const current = await this.meetingsRepository.findById(id);

        if (current?.status !== MEETING_STATUS.ENDED) {
          throw new ConflictException(MeetingMessages.STATE_CHANGED);
        }

        ended = current;
      }
    } else if (meeting.status !== MEETING_STATUS.ENDED) {
      throw new ConflictException(MeetingMessages.INVALID_STATUS);
    }

    this.events.emit({ type: 'meeting.closed', meetingId: id });

    try {
      await this.livekit.deleteRoom(id);
    } catch (err) {
      this.logger.error(`Failed to close room of meeting ${id}`, err);
      throw new ServiceUnavailableException(MeetingMessages.ROOM_CLOSE_FAILED);
    }

    return ended;
  }

  private async endStale(): Promise<number> {
    const cutoff = new Date(Date.now() - MAX_LIVE_DURATION_MS);

    const stale = await this.meetingsRepository.findStaleLiveIds(
      cutoff,
      STALE_BATCH_SIZE,
    );

    let ended = 0;

    for (const { _id } of stale) {
      try {
        const result = await this.meetingsRepository.transition(
          _id,
          null,
          MEETING_STATUS.LIVE,
          { status: MEETING_STATUS.ENDED, endedAt: new Date() },
        );

        if (result) {
          ended++;

          await this.activity.record({
            action: ACTIVITY_ACTION.MEETING_ENDED,
            meetingId: _id,
            metadata: { reason: 'STALE' },
          });

          await this.livekit.deleteRoom(_id);
        }
      } catch (err) {
        this.logger.error(`Failed to end stale meeting ${_id}`, err);
      }
    }

    return ended;
  }

  private async closeOrphanRooms(): Promise<number> {
    if (!this.livekit.isConfigured()) {
      return 0;
    }

    let names: string[];

    try {
      names = await this.livekit.listRoomNames();
    } catch (err) {
      this.logger.error('Failed to list LiveKit rooms', err);
      return 0;
    }

    const candidates = names.filter((name) => UUID_PATTERN.test(name));

    if (candidates.length === 0) {
      return 0;
    }

    const meetings = await this.meetingsRepository.findStatuses(candidates);
    let closed = 0;

    for (const meeting of meetings) {
      if (
        meeting.status !== MEETING_STATUS.ENDED &&
        meeting.status !== MEETING_STATUS.CANCELLED
      ) {
        continue;
      }

      try {
        await this.livekit.deleteRoom(meeting._id);
        closed++;
      } catch (err) {
        this.logger.error(`Failed to close orphan room ${meeting._id}`, err);
      }
    }

    return closed;
  }

  private async deleteRoomQuietly(id: string): Promise<void> {
    try {
      await this.livekit.deleteRoom(id);
    } catch (err) {
      this.logger.error(`Failed to clean up room ${id}`, err);
    }
  }
}
