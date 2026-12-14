import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../common/constants/participants.constant';
import { RECORDING_STATUS } from '../../common/constants/recordings.constant';
import { escapeRegex } from '../../common/utils/regex.util';
import type { ChatMessageDocument } from '../chat/schemas/chat-message.schema';
import { ChatMessage } from '../chat/schemas/chat-message.schema';
import type { MeetingDocument } from '../meetings/schemas/meeting.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import type { ParticipantDocument } from '../participants/schemas/participant.schema';
import { Participant } from '../participants/schemas/participant.schema';
import type { RecordingDocument } from '../recordings/schemas/recording.schema';
import { Recording } from '../recordings/schemas/recording.schema';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type {
  AdminMeetingsFilter,
  AdminRecordingsFilter,
  MeetingActivity,
  UserActivityStats,
} from './helpers/admin.types';

@Injectable()
export class AdminRepository {
  constructor(
    @InjectModel(Meeting.name)
    private readonly meetingModel: Model<MeetingDocument>,
    @InjectModel(Participant.name)
    private readonly participantModel: Model<ParticipantDocument>,
    @InjectModel(Recording.name)
    private readonly recordingModel: Model<RecordingDocument>,
    @InjectModel(ChatMessage.name)
    private readonly chatModel: Model<ChatMessageDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  findUserBasics(id: string) {
    return this.userModel
      .findOne({ _id: id })
      .select('role status')
      .lean<{ _id: string; role: string; status: string }>()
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

  async userActivity(userId: string): Promise<UserActivityStats> {
    const [hosted, attended, removed, recordings] = await Promise.all([
      this.meetingModel.aggregate<{ _id: string; n: number }>([
        { $match: { hostId: userId } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      this.participantModel
        .countDocuments({
          userId,
          role: { $ne: PARTICIPANT_ROLE.HOST },
          admittedAt: { $ne: null },
          status: {
            $nin: [PARTICIPANT_STATUS.REMOVED, PARTICIPANT_STATUS.DENIED],
          },
        })
        .exec(),
      this.participantModel
        .countDocuments({ userId, status: PARTICIPANT_STATUS.REMOVED })
        .exec(),
      this.recordingModel.aggregate<{ count: number; bytes: number }>([
        {
          $match: { hostId: userId, status: RECORDING_STATUS.COMPLETED },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            bytes: { $sum: { $ifNull: ['$sizeBytes', 0] } },
          },
        },
      ]),
    ]);

    const hostedByStatus = Object.fromEntries(
      Object.values(MEETING_STATUS).map((status) => [status, 0]),
    ) as Record<string, number>;

    for (const row of hosted) {
      hostedByStatus[row._id] = row.n;
    }

    return {
      hostedByStatus,
      attendedMeetings: attended,
      removedFromMeetings: removed,
      recordings: {
        count: recordings[0]?.count ?? 0,
        bytes: recordings[0]?.bytes ?? 0,
      },
    };
  }

  findMeetings(filter: AdminMeetingsFilter, skip: number, take: number) {
    return this.meetingModel
      .find(this.meetingsQuery(filter))
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Meeting[]>()
      .exec();
  }

  countMeetings(filter: AdminMeetingsFilter) {
    return this.meetingModel.countDocuments(this.meetingsQuery(filter)).exec();
  }

  findMeeting(id: string) {
    return this.meetingModel.findOne({ _id: id }).lean<Meeting>().exec();
  }

  async meetingActivity(meetingId: string): Promise<MeetingActivity> {
    const [participants, activeRecording, messages] = await Promise.all([
      this.participantModel.aggregate<{
        admitted: number;
        connectedNow: number;
        waiting: number;
        removed: number;
      }>([
        { $match: { meetingId } },
        {
          $group: {
            _id: null,
            admitted: {
              $sum: { $cond: [{ $gt: ['$admittedAt', null] }, 1, 0] },
            },
            connectedNow: {
              $sum: { $cond: [{ $gt: ['$connectedSince', null] }, 1, 0] },
            },
            waiting: {
              $sum: {
                $cond: [{ $eq: ['$status', PARTICIPANT_STATUS.WAITING] }, 1, 0],
              },
            },
            removed: {
              $sum: {
                $cond: [{ $eq: ['$status', PARTICIPANT_STATUS.REMOVED] }, 1, 0],
              },
            },
          },
        },
        { $project: { _id: 0 } },
      ]),
      this.recordingModel.exists({ meetingId, active: true }).exec(),
      this.chatModel.countDocuments({ meetingId, deletedAt: null }).exec(),
    ]);

    const row = participants[0];

    return {
      admitted: row?.admitted ?? 0,
      connectedNow: row?.connectedNow ?? 0,
      waiting: row?.waiting ?? 0,
      removed: row?.removed ?? 0,
      activeRecording: activeRecording !== null,
      messages,
    };
  }

  findRecordings(filter: AdminRecordingsFilter, skip: number, take: number) {
    return this.recordingModel
      .find(this.recordingsQuery(filter))
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Recording[]>()
      .exec();
  }

  countRecordings(filter: AdminRecordingsFilter) {
    return this.recordingModel
      .countDocuments(this.recordingsQuery(filter))
      .exec();
  }

  private meetingsQuery(filter: AdminMeetingsFilter) {
    const title = filter.search?.trim();

    return {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.hostId ? { hostId: filter.hostId } : {}),
      ...(filter.seriesId ? { seriesId: filter.seriesId } : {}),
      ...(title
        ? { title: { $regex: escapeRegex(title), $options: 'i' } }
        : {}),
      ...(filter.from || filter.to
        ? {
            createdAt: {
              ...(filter.from ? { $gte: filter.from } : {}),
              ...(filter.to ? { $lte: filter.to } : {}),
            },
          }
        : {}),
    };
  }

  private recordingsQuery(filter: AdminRecordingsFilter) {
    return {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.hostId ? { hostId: filter.hostId } : {}),
      ...(filter.meetingId ? { meetingId: filter.meetingId } : {}),
    };
  }
}
