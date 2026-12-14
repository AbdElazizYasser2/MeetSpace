import { Injectable } from '@nestjs/common';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { PARTICIPANT_STATUS } from '../../common/constants/participants.constant';
import { MeetingsService } from '../meetings/meetings.service';
import type { Meeting } from '../meetings/schemas/meeting.schema';
import { ParticipantsService } from '../participants/participants.service';
import type { Participant } from '../participants/schemas/participant.schema';
import { RealtimeError } from './realtime.errors';

@Injectable()
export class RealtimeAccessService {
  constructor(
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
  ) {}

  async assertMember(
    userId: string,
    meetingId: string,
  ): Promise<{ meeting: Meeting; participant: Participant }> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new RealtimeError('NOT_FOUND', 'Meeting not found');
    }

    if (meeting.status !== MEETING_STATUS.LIVE) {
      throw new RealtimeError('MEETING_NOT_LIVE', 'The meeting is not live');
    }

    const participant = await this.participantsService.findEntry(
      meetingId,
      userId,
    );

    if (participant?.status !== PARTICIPANT_STATUS.ADMITTED) {
      throw new RealtimeError('NOT_A_MEMBER', 'You are not in this meeting');
    }

    return { meeting, participant };
  }
}
