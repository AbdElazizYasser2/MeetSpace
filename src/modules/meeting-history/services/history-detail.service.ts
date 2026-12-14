import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { HistoryMessages } from '../../../common/constants/messages.constant';
import { PARTICIPANT_STATUS } from '../../../common/constants/participants.constant';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { Participant } from '../../participants/schemas/participant.schema';
import { REACTION_TYPES } from '../../reactions/helpers/reactions.constants';
import { durationSeconds } from '../helpers/history.utils';
import { MeetingHistoryRepository } from '../meeting-history.repository';

@Injectable()
export class HistoryDetailService {
  constructor(private readonly repository: MeetingHistoryRepository) {}

  async get(userId: string, meetingId: string) {
    const meeting = await this.repository.findMeeting(meetingId);

    if (!meeting) {
      throw new NotFoundException(HistoryMessages.NOT_FOUND);
    }

    if (meeting.hostId === userId) {
      this.assertEnded(meeting);

      return this.hostDetail(meeting);
    }

    const participation = await this.repository.findParticipation(
      meetingId,
      userId,
    );

    if (
      !participation?.admittedAt ||
      participation.status === PARTICIPANT_STATUS.REMOVED ||
      participation.status === PARTICIPANT_STATUS.DENIED
    ) {
      throw new NotFoundException(HistoryMessages.NOT_FOUND);
    }

    this.assertEnded(meeting);

    return this.attendeeDetail(meeting, participation);
  }

  private async hostDetail(meeting: Meeting) {
    const id = meeting._id;

    const [participants, publicMessages, reactions, recordings, invitations] =
      await Promise.all([
        this.repository.participantStats(id),
        this.repository.countPublicMessages(id),
        this.repository.findReactionSummary(id),
        this.repository.recordingCounts(id),
        this.repository.invitationCounts(id),
      ]);

    return {
      viewer: 'HOST' as const,
      meeting: {
        id,
        code: meeting.code,
        title: meeting.title,
        description: meeting.description,
        seriesId: meeting.seriesId ?? null,
        scheduledStartAt: meeting.scheduledStartAt,
        scheduledEndAt: meeting.scheduledEndAt,
        startedAt: meeting.startedAt,
        endedAt: meeting.endedAt,
        durationSeconds: durationSeconds(meeting),
      },
      participants: {
        ...participants,
        averageSeconds:
          participants.attended > 0
            ? Math.round(participants.totalSeconds / participants.attended)
            : 0,
      },
      chat: { publicMessages },
      reactions: {
        total: reactions?.totalReactions ?? 0,
        handRaises: reactions?.handRaises ?? 0,
        byType: Object.fromEntries(
          REACTION_TYPES.map((type) => [
            type,
            reactions?.reactions?.[type] ?? 0,
          ]),
        ),
      },
      recordings,
      invitations,
    };
  }

  private async attendeeDetail(meeting: Meeting, participation: Participant) {
    const [counts, recordings, names] = await Promise.all([
      this.repository.countAdmittedByMeeting([meeting._id]),
      this.repository.recordingCounts(meeting._id),
      this.repository.userNames([meeting.hostId]),
    ]);

    const duration = durationSeconds(meeting);
    const seconds = participation.totalSeconds ?? 0;

    return {
      viewer: 'ATTENDEE' as const,
      meeting: {
        id: meeting._id,
        title: meeting.title,
        hostName: names.get(meeting.hostId) ?? 'Unknown',
        scheduledStartAt: meeting.scheduledStartAt,
        startedAt: meeting.startedAt,
        endedAt: meeting.endedAt,
        durationSeconds: duration,
      },
      me: {
        role: participation.role,
        admittedAt: participation.admittedAt,
        firstJoinedAt: participation.firstJoinedAt ?? null,
        leftAt: participation.leftAt,
        secondsAttended: seconds,
        attendancePercent: duration
          ? Math.min(100, Math.round((seconds / duration) * 100))
          : null,
      },
      participants: { admitted: counts.get(meeting._id) ?? 0 },
      recordings: { shared: recordings.shared },
    };
  }

  private assertEnded(meeting: Meeting) {
    if (meeting.status !== MEETING_STATUS.ENDED) {
      throw new ConflictException(HistoryMessages.NOT_ENDED);
    }
  }
}
