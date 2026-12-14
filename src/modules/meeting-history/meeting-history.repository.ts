import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { INVITATION_STATUS } from '../../common/constants/invitations.constant';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../common/constants/participants.constant';
import { RECORDING_STATUS } from '../../common/constants/recordings.constant';
import { escapeRegex } from '../../common/utils/regex.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { ChatMessageDocument } from '../chat/schemas/chat-message.schema';
import { ChatMessage } from '../chat/schemas/chat-message.schema';
import type { InvitationDocument } from '../invitations/schemas/invitation.schema';
import { Invitation } from '../invitations/schemas/invitation.schema';
import type { MeetingDocument } from '../meetings/schemas/meeting.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import type { ParticipantDocument } from '../participants/schemas/participant.schema';
import { Participant } from '../participants/schemas/participant.schema';
import type { ReactionSummaryDocument } from '../reactions/schemas/reaction-summary.schema';
import { ReactionSummary } from '../reactions/schemas/reaction-summary.schema';
import type { RecordingDocument } from '../recordings/schemas/recording.schema';
import { Recording } from '../recordings/schemas/recording.schema';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type {
  AttendedRow,
  HistoryFilter,
  InvitationCounts,
  ParticipantStats,
  RecordingCounts,
} from './helpers/history.types';

function endedRange(filter: HistoryFilter) {
  if (!filter.from && !filter.to) {
    return null;
  }

  return {
    ...(filter.from ? { $gte: filter.from } : {}),
    ...(filter.to ? { $lte: filter.to } : {}),
  };
}

function titleRegex(search: string | undefined) {
  const term = search?.trim();

  return term ? { $regex: escapeRegex(term), $options: 'i' } : null;
}

@Injectable()
export class MeetingHistoryRepository {
  constructor(
    @InjectModel(Meeting.name, DATABASE_CONNECTION_NAME)
    private readonly meetingModel: Model<MeetingDocument>,
    @InjectModel(Participant.name, DATABASE_CONNECTION_NAME)
    private readonly participantModel: Model<ParticipantDocument>,
    @InjectModel(ChatMessage.name, DATABASE_CONNECTION_NAME)
    private readonly chatModel: Model<ChatMessageDocument>,
    @InjectModel(ReactionSummary.name, DATABASE_CONNECTION_NAME)
    private readonly reactionModel: Model<ReactionSummaryDocument>,
    @InjectModel(Recording.name, DATABASE_CONNECTION_NAME)
    private readonly recordingModel: Model<RecordingDocument>,
    @InjectModel(Invitation.name, DATABASE_CONNECTION_NAME)
    private readonly invitationModel: Model<InvitationDocument>,
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findMeeting(id: string) {
    return this.meetingModel.findOne({ _id: id }).lean<Meeting>().exec();
  }

  findParticipation(meetingId: string, userId: string) {
    return this.participantModel
      .findOne({ meetingId, userId })
      .lean<Participant>()
      .exec();
  }

  findHosted(
    hostId: string,
    filter: HistoryFilter,
    skip: number,
    take: number,
  ) {
    return this.meetingModel
      .find(this.hostedFilter(hostId, filter))
      .sort({ endedAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Meeting[]>()
      .exec();
  }

  countHosted(hostId: string, filter: HistoryFilter) {
    return this.meetingModel
      .countDocuments(this.hostedFilter(hostId, filter))
      .exec();
  }

  async findAttended(
    userId: string,
    filter: HistoryFilter,
    skip: number,
    take: number,
  ): Promise<{ items: AttendedRow[]; total: number }> {
    const meetingMatch: Record<string, unknown> = {
      'meeting.status': MEETING_STATUS.ENDED,
      'meeting.hostId': { $ne: userId },
    };

    const range = endedRange(filter);
    const title = titleRegex(filter.search);

    if (range) {
      meetingMatch['meeting.endedAt'] = range;
    }

    if (title) {
      meetingMatch['meeting.title'] = title;
    }

    const [result] = await this.participantModel.aggregate<{
      items: AttendedRow[];
      total: { n: number }[];
    }>([
      {
        $match: {
          userId,
          admittedAt: { $ne: null },
          status: {
            $nin: [PARTICIPANT_STATUS.REMOVED, PARTICIPANT_STATUS.DENIED],
          },
        },
      },
      {
        $lookup: {
          from: 'meetings',
          localField: 'meetingId',
          foreignField: '_id',
          as: 'meeting',
        },
      },
      { $unwind: '$meeting' },
      { $match: meetingMatch },
      { $sort: { 'meeting.endedAt': -1, 'meeting._id': 1 } },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: take },
            {
              $project: {
                meeting: 1,
                role: 1,
                admittedAt: 1,
                firstJoinedAt: 1,
                leftAt: 1,
                totalSeconds: 1,
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]);

    return { items: result?.items ?? [], total: result?.total?.[0]?.n ?? 0 };
  }

  async countAdmittedByMeeting(
    meetingIds: string[],
  ): Promise<Map<string, number>> {
    if (meetingIds.length === 0) {
      return new Map();
    }

    const rows = await this.participantModel.aggregate<{
      _id: string;
      n: number;
    }>([
      {
        $match: { meetingId: { $in: meetingIds }, admittedAt: { $ne: null } },
      },
      { $group: { _id: '$meetingId', n: { $sum: 1 } } },
    ]);

    return new Map(rows.map((row) => [row._id, row.n]));
  }

  async participantStats(meetingId: string): Promise<ParticipantStats> {
    const [row] = await this.participantModel.aggregate<ParticipantStats>([
      { $match: { meetingId } },
      {
        $group: {
          _id: null,
          admitted: { $sum: { $cond: [{ $gt: ['$admittedAt', null] }, 1, 0] } },
          attended: {
            $sum: { $cond: [{ $gt: ['$firstJoinedAt', null] }, 1, 0] },
          },
          removed: {
            $sum: {
              $cond: [{ $eq: ['$status', PARTICIPANT_STATUS.REMOVED] }, 1, 0],
            },
          },
          denied: {
            $sum: {
              $cond: [{ $eq: ['$status', PARTICIPANT_STATUS.DENIED] }, 1, 0],
            },
          },
          coHosts: {
            $sum: {
              $cond: [{ $eq: ['$role', PARTICIPANT_ROLE.CO_HOST] }, 1, 0],
            },
          },
          totalSeconds: { $sum: { $ifNull: ['$totalSeconds', 0] } },
        },
      },
      { $project: { _id: 0 } },
    ]);

    return (
      row ?? {
        admitted: 0,
        attended: 0,
        removed: 0,
        denied: 0,
        coHosts: 0,
        totalSeconds: 0,
      }
    );
  }

  countPublicMessages(meetingId: string) {
    return this.chatModel
      .countDocuments({ meetingId, recipientId: null, deletedAt: null })
      .exec();
  }

  findReactionSummary(meetingId: string) {
    return this.reactionModel
      .findOne({ _id: meetingId })
      .lean<ReactionSummary>()
      .exec();
  }

  async recordingCounts(meetingId: string): Promise<RecordingCounts> {
    const [total, completed, shared] = await Promise.all([
      this.recordingModel
        .countDocuments({
          meetingId,
          status: { $ne: RECORDING_STATUS.DELETED },
        })
        .exec(),
      this.recordingModel
        .countDocuments({ meetingId, status: RECORDING_STATUS.COMPLETED })
        .exec(),
      this.recordingModel
        .countDocuments({
          meetingId,
          status: RECORDING_STATUS.COMPLETED,
          shared: true,
        })
        .exec(),
    ]);

    return { total, completed, shared };
  }

  async invitationCounts(meetingId: string): Promise<InvitationCounts> {
    const [total, accepted] = await Promise.all([
      this.invitationModel
        .countDocuments({
          meetingId,
          status: { $ne: INVITATION_STATUS.REVOKED },
        })
        .exec(),
      this.invitationModel
        .countDocuments({ meetingId, status: INVITATION_STATUS.ACCEPTED })
        .exec(),
    ]);

    return { total, accepted };
  }

  findAttendance(meetingId: string, skip: number, take: number) {
    return this.participantModel
      .find({ meetingId, admittedAt: { $ne: null } })
      .sort({ admittedAt: 1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Participant[]>()
      .exec();
  }

  countAttendance(meetingId: string) {
    return this.participantModel
      .countDocuments({ meetingId, admittedAt: { $ne: null } })
      .exec();
  }

  async userNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }

    const users = await this.userModel
      .find({ _id: { $in: ids } })
      .select('firstName lastName')
      .lean<{ _id: string; firstName: string; lastName: string }[]>()
      .exec();

    return new Map(
      users.map((user) => [user._id, `${user.firstName} ${user.lastName}`]),
    );
  }

  private hostedFilter(hostId: string, filter: HistoryFilter) {
    const range = endedRange(filter);
    const title = titleRegex(filter.search);

    return {
      hostId,
      status: MEETING_STATUS.ENDED,
      ...(range ? { endedAt: range } : {}),
      ...(title ? { title } : {}),
      ...(filter.seriesId ? { seriesId: filter.seriesId } : {}),
    };
  }
}
