import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { InvitationStatus } from '../../common/constants/invitations.constant';
import { INVITATION_STATUS } from '../../common/constants/invitations.constant';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import { MAX_SENDS_PER_INVITATION } from './helpers/invitations.constants';
import type {
  HostIdentity,
  NewInvitation,
  UserIdentity,
} from './helpers/invitations.types';
import type { InvitationDocument } from './schemas/invitation.schema';
import { Invitation } from './schemas/invitation.schema';

function matchUser(userId: string, verifiedEmail: string | null) {
  return [{ userId }, ...(verifiedEmail ? [{ email: verifiedEmail }] : [])];
}

@Injectable()
export class InvitationsRepository {
  constructor(
    @InjectModel(Invitation.name, DATABASE_CONNECTION_NAME)
    private readonly invitationModel: Model<InvitationDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findInMeeting(id: string, meetingId: string) {
    return this.invitationModel
      .findOne({ _id: id, meetingId })
      .lean<Invitation>()
      .exec();
  }

  findByEmails(meetingId: string, emails: string[]) {
    return this.invitationModel
      .find({ meetingId, email: { $in: emails } })
      .lean<Invitation[]>()
      .exec();
  }

  findMany(
    meetingId: string,
    status: InvitationStatus | undefined,
    skip: number,
    take: number,
  ) {
    return this.invitationModel
      .find({ meetingId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Invitation[]>()
      .exec();
  }

  countMany(meetingId: string, status: InvitationStatus | undefined) {
    return this.invitationModel
      .countDocuments({ meetingId, ...(status ? { status } : {}) })
      .exec();
  }

  countActive(meetingId: string) {
    return this.invitationModel
      .countDocuments({ meetingId, status: { $ne: INVITATION_STATUS.REVOKED } })
      .exec();
  }

  async existsActiveFor(
    meetingId: string,
    userId: string,
    verifiedEmail: string | null,
  ): Promise<boolean> {
    const found = await this.invitationModel
      .exists({
        meetingId,
        status: {
          $in: [INVITATION_STATUS.PENDING, INVITATION_STATUS.ACCEPTED],
        },
        $or: matchUser(userId, verifiedEmail),
      })
      .exec();

    return found !== null;
  }

  findMineCandidates(
    userId: string,
    verifiedEmail: string | null,
    limit: number,
  ) {
    return this.invitationModel
      .find({
        status: INVITATION_STATUS.PENDING,
        $or: matchUser(userId, verifiedEmail),
      })
      .sort({ createdAt: -1, _id: 1 })
      .limit(limit)
      .lean<Invitation[]>()
      .exec();
  }

  async findUsersByEmails(emails: string[]): Promise<Map<string, string>> {
    const users = await this.userModel
      .find({ email: { $in: emails }, deletedAt: null })
      .select('email')
      .lean<{ _id: string; email: string }[]>()
      .exec();

    return new Map(users.map((user) => [user.email, user._id]));
  }

  findHost(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('email emailVerifiedAt firstName lastName timezone')
      .lean<HostIdentity>()
      .exec();
  }

  findUserIdentity(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('email emailVerifiedAt')
      .lean<UserIdentity>()
      .exec();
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

  async createIfAbsent(data: NewInvitation): Promise<Invitation | null> {
    try {
      const doc = await this.invitationModel.create(data);

      return doc.toObject() as Invitation;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return null;
      }
      throw error;
    }
  }

  reactivate(
    id: string,
    meetingId: string,
    data: {
      userId: string | null;
      message: string | null;
      scheduleNotifiedVersion: number;
    },
  ) {
    return this.invitationModel
      .findOneAndUpdate(
        { _id: id, meetingId, status: INVITATION_STATUS.REVOKED },
        {
          $set: {
            status: INVITATION_STATUS.PENDING,
            userId: data.userId,
            message: data.message,
            sendCount: 0,
            lastSentAt: null,
            acceptedAt: null,
            revokedAt: null,
            reminderSentAt: null,
            cancelNotifiedAt: null,
            expireAt: null,
            scheduleNotifiedVersion: data.scheduleNotifiedVersion,
          },
        },
        { new: true },
      )
      .lean<Invitation>()
      .exec();
  }

  async markSent(id: string): Promise<void> {
    await this.invitationModel.updateOne(
      { _id: id },
      { $set: { lastSentAt: new Date() }, $inc: { sendCount: 1 } },
    );
  }

  claimResend(meetingId: string, id: string, cooldownBefore: Date) {
    return this.invitationModel
      .findOneAndUpdate(
        {
          _id: id,
          meetingId,
          status: INVITATION_STATUS.PENDING,
          sendCount: { $lt: MAX_SENDS_PER_INVITATION },
          $or: [{ lastSentAt: null }, { lastSentAt: { $lt: cooldownBefore } }],
        },
        { $set: { lastSentAt: new Date() }, $inc: { sendCount: 1 } },
        { new: true },
      )
      .lean<Invitation>()
      .exec();
  }

  async releaseResend(id: string): Promise<void> {
    await this.invitationModel.updateOne(
      { _id: id },
      { $inc: { sendCount: -1 }, $set: { lastSentAt: null } },
    );
  }

  revoke(meetingId: string, id: string) {
    return this.invitationModel
      .findOneAndUpdate(
        {
          _id: id,
          meetingId,
          status: {
            $in: [INVITATION_STATUS.PENDING, INVITATION_STATUS.ACCEPTED],
          },
        },
        {
          $set: { status: INVITATION_STATUS.REVOKED, revokedAt: new Date() },
        },
        { new: true },
      )
      .lean<Invitation>()
      .exec();
  }

  async markAccepted(
    meetingId: string,
    userId: string,
    verifiedEmail: string | null,
  ): Promise<void> {
    await this.invitationModel.updateMany(
      {
        meetingId,
        status: INVITATION_STATUS.PENDING,
        $or: matchUser(userId, verifiedEmail),
      },
      {
        $set: { status: INVITATION_STATUS.ACCEPTED, acceptedAt: new Date() },
      },
    );
  }

  async removeForUser(userId: string, email: string): Promise<number> {
    const result = await this.invitationModel.deleteMany({
      $or: [{ userId }, { email }],
    });

    return result.deletedCount;
  }
}
