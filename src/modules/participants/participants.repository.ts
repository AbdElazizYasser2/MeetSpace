import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { ParticipantStatus } from '../../common/constants/participants.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../common/constants/participants.constant';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type { NewParticipant } from './helpers/participants.types';
import type { ParticipantDocument } from './schemas/participant.schema';
import { Participant } from './schemas/participant.schema';

@Injectable()
export class ParticipantsRepository {
  constructor(
    @InjectModel(Participant.name, DATABASE_CONNECTION_NAME)
    private readonly participantModel: Model<ParticipantDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  find(meetingId: string, userId: string) {
    return this.participantModel
      .findOne({ meetingId, userId })
      .lean<Participant>()
      .exec();
  }

  findInMeeting(id: string, meetingId: string) {
    return this.participantModel
      .findOne({ _id: id, meetingId })
      .lean<Participant>()
      .exec();
  }

  findMany(
    meetingId: string,
    status: ParticipantStatus | undefined,
    freshSince: Date,
    skip: number,
    take: number,
  ) {
    return this.participantModel
      .find(this.listFilter(meetingId, status, freshSince))
      .sort({ createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Participant[]>()
      .exec();
  }

  countMany(
    meetingId: string,
    status: ParticipantStatus | undefined,
    freshSince: Date,
  ) {
    return this.participantModel
      .countDocuments(this.listFilter(meetingId, status, freshSince))
      .exec();
  }

  findModerators(meetingId: string) {
    return this.participantModel
      .find({
        meetingId,
        status: PARTICIPANT_STATUS.ADMITTED,
        role: { $in: [PARTICIPANT_ROLE.HOST, PARTICIPANT_ROLE.CO_HOST] },
      })
      .sort({ createdAt: 1, _id: 1 })
      .lean<Participant[]>()
      .exec();
  }

  countFreshWaiting(meetingId: string, since: Date) {
    return this.participantModel
      .countDocuments({
        meetingId,
        status: PARTICIPANT_STATUS.WAITING,
        lastSeenAt: { $gte: since },
      })
      .exec();
  }

  countCoHosts(meetingId: string) {
    return this.participantModel
      .countDocuments({ meetingId, role: PARTICIPANT_ROLE.CO_HOST })
      .exec();
  }

  findUserName(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('firstName lastName')
      .lean<{ firstName: string; lastName: string }>()
      .exec();
  }

  async markConnected(
    meetingId: string,
    userId: string,
    at: Date,
  ): Promise<boolean> {
    const result = await this.participantModel.updateOne(
      {
        meetingId,
        userId,
        status: PARTICIPANT_STATUS.ADMITTED,
        $or: [{ presenceAt: null }, { presenceAt: { $lte: at } }],
      },
      { $set: { connectedSince: at, presenceAt: at } },
    );

    if (result.matchedCount === 0) {
      return false;
    }

    await this.participantModel.updateOne(
      { meetingId, userId, firstJoinedAt: null },
      { $set: { firstJoinedAt: at } },
    );

    return true;
  }

  async markDisconnected(
    meetingId: string,
    userId: string,
    at: Date,
    force = false,
  ): Promise<boolean> {
    const current = await this.participantModel
      .findOne({ meetingId, userId })
      .select('connectedSince presenceAt')
      .lean<{
        _id: string;
        connectedSince: Date | null;
        presenceAt: Date | null;
      }>()
      .exec();

    if (!current?.connectedSince) {
      return false;
    }

    if (!force && current.presenceAt && current.presenceAt > at) {
      return false;
    }

    const seconds = Math.max(
      0,
      Math.round((at.getTime() - current.connectedSince.getTime()) / 1000),
    );

    const result = await this.participantModel.updateOne(
      { _id: current._id, connectedSince: current.connectedSince },
      {
        $inc: { totalSeconds: seconds },
        $set: { connectedSince: null, presenceAt: at },
      },
    );

    return result.modifiedCount === 1;
  }

  async closeMeeting(meetingId: string, at: Date): Promise<void> {
    const connected = await this.participantModel
      .find({ meetingId, connectedSince: { $ne: null } })
      .select('userId')
      .lean<{ userId: string }[]>()
      .exec();

    for (const participant of connected) {
      await this.markDisconnected(meetingId, participant.userId, at, true);
    }

    await this.participantModel.updateMany(
      {
        meetingId,
        status: {
          $in: [PARTICIPANT_STATUS.WAITING, PARTICIPANT_STATUS.ADMITTED],
        },
      },
      { $set: { status: PARTICIPANT_STATUS.LEFT, leftAt: at } },
    );
  }

  async findMeetingIdsWithOpenState(meetingIds: string[]): Promise<string[]> {
    if (meetingIds.length === 0) {
      return [];
    }

    const ids = await this.participantModel
      .distinct('meetingId', {
        meetingId: { $in: meetingIds },
        $or: [
          {
            status: {
              $in: [PARTICIPANT_STATUS.WAITING, PARTICIPANT_STATUS.ADMITTED],
            },
          },
          { connectedSince: { $ne: null } },
        ],
      })
      .exec();

    return ids as string[];
  }

  async findUserNames(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) {
      return new Map();
    }

    const users = await this.userModel
      .find({ _id: { $in: userIds } })
      .select('firstName lastName')
      .lean<{ _id: string; firstName: string; lastName: string }[]>()
      .exec();

    return new Map(
      users.map((user) => [user._id, `${user.firstName} ${user.lastName}`]),
    );
  }

  async createIfAbsent(data: NewParticipant): Promise<Participant | null> {
    try {
      const doc = await this.participantModel.create(data);

      return doc.toObject() as Participant;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return null;
      }
      throw error;
    }
  }

  transition(
    filter: Record<string, unknown>,
    from: ParticipantStatus[],
    set: Record<string, unknown>,
  ) {
    return this.participantModel
      .findOneAndUpdate(
        { ...filter, status: { $in: from } },
        { $set: set },
        { new: true, runValidators: true },
      )
      .lean<Participant>()
      .exec();
  }

  async touchSeen(id: string): Promise<void> {
    await this.participantModel.updateOne(
      { _id: id },
      { $set: { lastSeenAt: new Date() } },
    );
  }

  async admitAllWaiting(
    meetingId: string,
    freshSince: Date,
    adminId: string,
  ): Promise<{ id: string; userId: string }[]> {
    const startedAt = new Date();

    await this.participantModel.updateMany(
      {
        meetingId,
        status: PARTICIPANT_STATUS.WAITING,
        lastSeenAt: { $gte: freshSince },
      },
      {
        $set: {
          status: PARTICIPANT_STATUS.ADMITTED,
          admittedAt: startedAt,
          admittedBy: adminId,
          leftAt: null,
          blockedAt: null,
          blockedBy: null,
        },
      },
    );

    const rows = await this.participantModel
      .find({
        meetingId,
        status: PARTICIPANT_STATUS.ADMITTED,
        admittedBy: adminId,
        admittedAt: startedAt,
      })
      .select('userId')
      .lean<{ _id: string; userId: string }[]>()
      .exec();

    return rows.map((row) => ({ id: row._id, userId: row.userId }));
  }

  private listFilter(
    meetingId: string,
    status: ParticipantStatus | undefined,
    freshSince: Date,
  ) {
    if (status === PARTICIPANT_STATUS.WAITING) {
      return { meetingId, status, lastSeenAt: { $gte: freshSince } };
    }

    if (status) {
      return { meetingId, status };
    }

    return {
      meetingId,
      $or: [
        { status: { $ne: PARTICIPANT_STATUS.WAITING } },
        {
          status: PARTICIPANT_STATUS.WAITING,
          lastSeenAt: { $gte: freshSince },
        },
      ],
    };
  }

  findOpenForUser(userId: string) {
    return this.participantModel
      .find({
        userId,
        status: {
          $in: [PARTICIPANT_STATUS.WAITING, PARTICIPANT_STATUS.ADMITTED],
        },
      })
      .select('meetingId status connectedSince')
      .lean<
        {
          _id: string;
          meetingId: string;
          status: ParticipantStatus;
          connectedSince: Date | null;
        }[]
      >()
      .exec();
  }

  async markLeftForUser(userId: string, at: Date): Promise<void> {
    await this.participantModel.updateMany(
      {
        userId,
        status: {
          $in: [PARTICIPANT_STATUS.WAITING, PARTICIPANT_STATUS.ADMITTED],
        },
      },
      { $set: { status: PARTICIPANT_STATUS.LEFT, leftAt: at } },
    );
  }
}
