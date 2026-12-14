import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { PARTICIPANT_STATUS } from '../../common/constants/participants.constant';
import { RECORDING_STATUS } from '../../common/constants/recordings.constant';
import { USER_STATUS } from '../../common/constants/users.constant';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { AccountDeletionDocument } from '../account-cleanup/schemas/account-deletion.schema';
import { AccountDeletion } from '../account-cleanup/schemas/account-deletion.schema';
import type { ChatMessageDocument } from '../chat/schemas/chat-message.schema';
import { ChatMessage } from '../chat/schemas/chat-message.schema';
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
import {
  IDS_CAP,
  STUCK_CLEANUP_ATTEMPTS,
  TOP_LIMIT,
} from './helpers/reports.constants';
import type {
  AdminCounts,
  AdminMeetingFacets,
  AttendeeFacets,
  HostExtras,
  HostFacets,
  Period,
} from './helpers/reports.types';
import { bucketFormat } from './helpers/reports.utils';

const DURATION_MS = {
  $cond: [
    { $and: [{ $ne: ['$startedAt', null] }, { $ne: ['$endedAt', null] }] },
    { $subtract: ['$endedAt', '$startedAt'] },
    0,
  ],
};

@Injectable()
export class ReportsRepository {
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
    @InjectModel(AccountDeletion.name, DATABASE_CONNECTION_NAME)
    private readonly deletionModel: Model<AccountDeletionDocument>,
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async findTimezone(userId: string): Promise<string | null> {
    const user = await this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('timezone')
      .lean<{ timezone: string }>()
      .exec();

    return user?.timezone ?? null;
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

  async hostOverview(hostId: string, period: Period): Promise<HostFacets> {
    const { from, to, groupBy, timezone } = period;

    const [result] = await this.meetingModel
      .aggregate<HostFacets>([
        {
          $match: {
            hostId,
            status: MEETING_STATUS.ENDED,
            endedAt: { $gte: from, $lt: to },
          },
        },
        {
          $project: {
            endedAt: 1,
            startedAt: 1,
            durationMs: DURATION_MS,
            bucket: {
              $dateToString: {
                format: bucketFormat(groupBy),
                date: '$endedAt',
                timezone,
              },
            },
            startDow: { $isoDayOfWeek: { date: '$startedAt', timezone } },
            startHour: { $hour: { date: '$startedAt', timezone } },
          },
        },
        {
          $lookup: {
            from: 'participants',
            let: { mid: '$_id' },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$meetingId', '$$mid'] },
                  admittedAt: { $ne: null },
                  userId: { $ne: hostId },
                },
              },
              {
                $project: {
                  _id: 0,
                  userId: 1,
                  seconds: { $ifNull: ['$totalSeconds', 0] },
                  attended: {
                    $cond: [{ $gt: ['$firstJoinedAt', null] }, 1, 0],
                  },
                },
              },
            ],
            as: 'p',
          },
        },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  meetings: { $sum: 1 },
                  durationMs: { $sum: '$durationMs' },
                  attendances: { $sum: { $size: '$p' } },
                  attended: { $sum: { $sum: '$p.attended' } },
                  attendedSeconds: { $sum: { $sum: '$p.seconds' } },
                },
              },
            ],
            unique: [
              { $unwind: '$p' },
              { $group: { _id: '$p.userId' } },
              { $count: 'n' },
            ],
            series: [
              {
                $group: {
                  _id: '$bucket',
                  meetings: { $sum: 1 },
                  durationMs: { $sum: '$durationMs' },
                  attendances: { $sum: { $size: '$p' } },
                },
              },
            ],
            weekday: [
              { $match: { startedAt: { $ne: null } } },
              { $group: { _id: '$startDow', n: { $sum: 1 } } },
            ],
            hours: [
              { $match: { startedAt: { $ne: null } } },
              { $group: { _id: '$startHour', n: { $sum: 1 } } },
            ],
            top: [
              { $unwind: '$p' },
              {
                $group: {
                  _id: '$p.userId',
                  meetings: { $sum: 1 },
                  seconds: { $sum: '$p.seconds' },
                },
              },
              { $sort: { meetings: -1, seconds: -1, _id: 1 } },
              { $limit: TOP_LIMIT },
            ],
            ids: [
              { $sort: { endedAt: -1 } },
              { $limit: IDS_CAP },
              { $project: { _id: 1 } },
            ],
          },
        },
      ])
      .allowDiskUse(true);

    return (
      result ?? {
        summary: [],
        unique: [],
        series: [],
        weekday: [],
        hours: [],
        top: [],
        ids: [],
      }
    );
  }

  async hostExtras(
    hostId: string,
    period: Period,
    meetingIds: string[],
  ): Promise<HostExtras> {
    const { from, to } = period;

    const [cancelled, missed, publicMessages, reactions, recordings] =
      await Promise.all([
        this.meetingModel
          .countDocuments({
            hostId,
            status: MEETING_STATUS.CANCELLED,
            cancelledAt: { $gte: from, $lt: to },
          })
          .exec(),
        this.meetingModel
          .countDocuments({
            hostId,
            status: MEETING_STATUS.MISSED,
            missedAt: { $gte: from, $lt: to },
          })
          .exec(),
        meetingIds.length
          ? this.chatModel
              .countDocuments({
                meetingId: { $in: meetingIds },
                recipientId: null,
                deletedAt: null,
              })
              .exec()
          : 0,
        meetingIds.length
          ? this.reactionModel.aggregate<{ total: number; hands: number }>([
              { $match: { _id: { $in: meetingIds } } },
              {
                $group: {
                  _id: null,
                  total: { $sum: '$totalReactions' },
                  hands: { $sum: '$handRaises' },
                },
              },
            ])
          : [],
        meetingIds.length
          ? this.recordingModel.aggregate<{
              count: number;
              bytes: number;
              seconds: number;
            }>([
              {
                $match: {
                  meetingId: { $in: meetingIds },
                  status: RECORDING_STATUS.COMPLETED,
                },
              },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  bytes: { $sum: { $ifNull: ['$sizeBytes', 0] } },
                  seconds: { $sum: { $ifNull: ['$durationSeconds', 0] } },
                },
              },
            ])
          : [],
      ]);

    return {
      cancelled,
      missed,
      publicMessages,
      reactions: {
        total: reactions[0]?.total ?? 0,
        handRaises: reactions[0]?.hands ?? 0,
      },
      recordings: {
        count: recordings[0]?.count ?? 0,
        bytes: recordings[0]?.bytes ?? 0,
        seconds: recordings[0]?.seconds ?? 0,
      },
    };
  }

  async attendeeOverview(
    userId: string,
    period: Period,
  ): Promise<AttendeeFacets> {
    const { from, to, groupBy, timezone } = period;

    const [result] = await this.participantModel
      .aggregate<AttendeeFacets>([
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
        {
          $match: {
            'meeting.status': MEETING_STATUS.ENDED,
            'meeting.hostId': { $ne: userId },
            'meeting.endedAt': { $gte: from, $lt: to },
          },
        },
        {
          $project: {
            hostId: '$meeting.hostId',
            seconds: { $ifNull: ['$totalSeconds', 0] },
            attended: { $cond: [{ $gt: ['$firstJoinedAt', null] }, 1, 0] },
            bucket: {
              $dateToString: {
                format: bucketFormat(groupBy),
                date: '$meeting.endedAt',
                timezone,
              },
            },
          },
        },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  meetings: { $sum: 1 },
                  attended: { $sum: '$attended' },
                  seconds: { $sum: '$seconds' },
                },
              },
            ],
            hosts: [{ $group: { _id: '$hostId' } }, { $count: 'n' }],
            series: [
              {
                $group: {
                  _id: '$bucket',
                  meetings: { $sum: 1 },
                  seconds: { $sum: '$seconds' },
                },
              },
            ],
          },
        },
      ])
      .allowDiskUse(true);

    return result ?? { summary: [], hosts: [], series: [] };
  }

  async adminMeetings(period: Period): Promise<AdminMeetingFacets> {
    const { from, to, groupBy, timezone } = period;

    const [result] = await this.meetingModel
      .aggregate<AdminMeetingFacets>([
        {
          $match: {
            status: MEETING_STATUS.ENDED,
            endedAt: { $gte: from, $lt: to },
          },
        },
        {
          $lookup: {
            from: 'participants',
            let: { mid: '$_id' },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$meetingId', '$$mid'] },
                  admittedAt: { $ne: null },
                },
              },
              { $count: 'n' },
            ],
            as: 'p',
          },
        },
        {
          $project: {
            hostId: 1,
            durationMs: DURATION_MS,
            attendances: { $ifNull: [{ $arrayElemAt: ['$p.n', 0] }, 0] },
            bucket: {
              $dateToString: {
                format: bucketFormat(groupBy),
                date: '$endedAt',
                timezone,
              },
            },
          },
        },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  meetings: { $sum: 1 },
                  durationMs: { $sum: '$durationMs' },
                  attendances: { $sum: '$attendances' },
                },
              },
            ],
            hosts: [{ $group: { _id: '$hostId' } }, { $count: 'n' }],
            series: [
              {
                $group: {
                  _id: '$bucket',
                  meetings: { $sum: 1 },
                  durationMs: { $sum: '$durationMs' },
                  attendances: { $sum: '$attendances' },
                },
              },
            ],
            topHosts: [
              {
                $group: {
                  _id: '$hostId',
                  meetings: { $sum: 1 },
                  durationMs: { $sum: '$durationMs' },
                  attendances: { $sum: '$attendances' },
                },
              },
              { $sort: { meetings: -1, _id: 1 } },
              { $limit: TOP_LIMIT },
            ],
          },
        },
      ])
      .allowDiskUse(true);

    return result ?? { summary: [], hosts: [], series: [], topHosts: [] };
  }

  newUsersSeries(period: Period) {
    const { from, to, groupBy, timezone } = period;

    return this.userModel.aggregate<{ _id: string; count: number }>([
      { $match: { deletedAt: null, createdAt: { $gte: from, $lt: to } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: bucketFormat(groupBy),
              date: '$createdAt',
              timezone,
            },
          },
          count: { $sum: 1 },
        },
      },
    ]);
  }

  async adminCounts(period: Period): Promise<AdminCounts> {
    const { from, to } = period;
    const now = new Date();

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      live,
      upcoming,
      cancelled,
      missed,
      stored,
      recordingsFailed,
      recordingsActive,
      pendingDeletions,
      stuckDeletions,
    ] = await Promise.all([
      this.userModel.countDocuments({ deletedAt: null }).exec(),
      this.userModel
        .countDocuments({
          deletedAt: null,
          lastLoginAt: { $gte: from, $lt: to },
        })
        .exec(),
      this.userModel
        .countDocuments({ deletedAt: null, status: USER_STATUS.SUSPENDED })
        .exec(),
      this.meetingModel.countDocuments({ status: MEETING_STATUS.LIVE }).exec(),
      this.meetingModel
        .countDocuments({
          status: MEETING_STATUS.SCHEDULED,
          scheduledStartAt: { $gte: now },
        })
        .exec(),
      this.meetingModel
        .countDocuments({
          status: MEETING_STATUS.CANCELLED,
          cancelledAt: { $gte: from, $lt: to },
        })
        .exec(),
      this.meetingModel
        .countDocuments({
          status: MEETING_STATUS.MISSED,
          missedAt: { $gte: from, $lt: to },
        })
        .exec(),
      this.recordingModel.aggregate<{ count: number; bytes: number }>([
        { $match: { status: RECORDING_STATUS.COMPLETED } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            bytes: { $sum: { $ifNull: ['$sizeBytes', 0] } },
          },
        },
      ]),
      this.recordingModel
        .countDocuments({
          status: { $in: [RECORDING_STATUS.FAILED, RECORDING_STATUS.ABORTED] },
          createdAt: { $gte: from, $lt: to },
        })
        .exec(),
      this.recordingModel.countDocuments({ active: true }).exec(),
      this.deletionModel.countDocuments({ completedAt: null }).exec(),
      this.deletionModel
        .countDocuments({
          completedAt: null,
          attempts: { $gte: STUCK_CLEANUP_ATTEMPTS },
        })
        .exec(),
    ]);

    return {
      totalUsers,
      activeUsers,
      suspendedUsers,
      live,
      upcoming,
      cancelled,
      missed,
      recordingsStored: {
        count: stored[0]?.count ?? 0,
        bytes: stored[0]?.bytes ?? 0,
      },
      recordingsFailed,
      recordingsActive,
      pendingDeletions,
      stuckDeletions,
    };
  }
}
