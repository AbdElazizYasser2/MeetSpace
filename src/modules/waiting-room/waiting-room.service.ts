import { Injectable, OnModuleInit } from '@nestjs/common';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import type { ParticipantStatus } from '../../common/constants/participants.constant';
import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { MeetingsService } from '../meetings/meetings.service';
import { ParticipantsService } from '../participants/participants.service';
import { RealtimeError } from '../realtime/realtime.errors';

@Injectable()
export class WaitingRoomService implements OnModuleInit {
  constructor(
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
    private readonly events: DomainEventsService,
  ) {}

  onModuleInit() {
    this.events.listen(
      'meeting.settings.changed',
      async ({ meetingId, actorId, waitingRoomEnabled }) => {
        if (!waitingRoomEnabled) {
          await this.participantsService.admitAll(actorId, meetingId);
        }
      },
    );
  }

  async enter(
    userId: string,
    meetingId: string,
  ): Promise<{ participantId: string; status: ParticipantStatus }> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new RealtimeError('NOT_FOUND', 'Meeting not found');
    }

    if (meeting.status !== MEETING_STATUS.LIVE) {
      throw new RealtimeError('MEETING_NOT_LIVE', 'The meeting is not live');
    }

    const entry = await this.participantsService.findEntry(meetingId, userId);

    if (!entry) {
      throw new RealtimeError('NOT_FOUND', 'Request to join the meeting first');
    }

    return { participantId: entry._id, status: entry.status };
  }

  async heartbeat(
    meetingId: string,
    userId: string,
  ): Promise<{ meetingLive: boolean; status: ParticipantStatus | null }> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting || meeting.status !== MEETING_STATUS.LIVE) {
      return { meetingLive: false, status: null };
    }

    const entry = await this.participantsService.heartbeatWaiting(
      meetingId,
      userId,
    );

    return { meetingLive: true, status: entry?.status ?? null };
  }
}
