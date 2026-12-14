import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';

import { INVITATION_STATUS } from '../../../common/constants/invitations.constant';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import type { SeriesStatus } from '../../../common/constants/series.constant';
import { SERIES_STATUS } from '../../../common/constants/series.constant';
import { isDuplicateKeyError } from '../../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../../infrastructure/database/database.constants';

import type { InvitationDocument } from '../../invitations/schemas/invitation.schema';
import { Invitation } from '../../invitations/schemas/invitation.schema';

import { generateMeetingCode } from '../../meetings/helpers/meetings.code';
import type { MeetingDocument } from '../../meetings/schemas/meeting.schema';
import { Meeting } from '../../meetings/schemas/meeting.schema';

import type { UserDocument } from '../../users/schemas/users.schema';
import { User } from '../../users/schemas/users.schema';

import { CODE_ATTEMPTS } from './helpers/series.constants';
import type {
  InviteeCopy,
  MeetingStub,
  NewOccurrence,
  NewSeries,
  SeriesHost,
} from './helpers/series.types';

import type {
  MeetingSeriesDocument,
  SeriesInvitee,
} from './schemas/series.schema';
import { MeetingSeries } from './schemas/series.schema';

function keyPatternOf(error: unknown): Record<string, unknown> | undefined {
  return typeof error === 'object' && error !== null && 'keyPattern' in error
    ? (error as { keyPattern?: Record<string, unknown> }).keyPattern
    : undefined;
}

@Injectable()
export class SeriesRepository {
  constructor(
    @InjectModel(MeetingSeries.name, DATABASE_CONNECTION_NAME)
    private readonly meetingSeriesModel: Model<MeetingSeriesDocument>,

    @InjectModel(Meeting.name, DATABASE_CONNECTION_NAME)
    private readonly meetingModel: Model<MeetingDocument>,

    @InjectModel(Invitation.name, DATABASE_CONNECTION_NAME)
    private readonly invitationModel: Model<InvitationDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findById(id: string) {
    return this.meetingSeriesModel
      .findOne({ _id: id })
      .lean<MeetingSeries>()
      .exec();
  }

  findForHost(id: string, hostId: string) {
    return this.meetingSeriesModel
      .findOne({ _id: id, hostId })
      .lean<MeetingSeries>()
      .exec();
  }

  findManyForHost(
    hostId: string,
    status: SeriesStatus | undefined,
    skip: number,
    take: number,
  ) {
    return this.meetingSeriesModel
      .find({ hostId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<MeetingSeries[]>()
      .exec();
  }

  countManyForHost(hostId: string, status: SeriesStatus | undefined) {
    return this.meetingSeriesModel
      .countDocuments({ hostId, ...(status ? { status } : {}) })
      .exec();
  }

  countActive(hostId: string) {
    return this.meetingSeriesModel
      .countDocuments({ hostId, status: SERIES_STATUS.ACTIVE })
      .exec();
  }

  findToGenerate(limit: number) {
    return this.meetingSeriesModel
      .find({
        status: SERIES_STATUS.ACTIVE,
        generationComplete: false,
      })
      .sort({ generatedThrough: 1, createdAt: 1 })
      .limit(limit)
      .lean<MeetingSeries[]>()
      .exec();
  }

  async findCompletableIds(limit: number): Promise<string[]> {
    const rows = await this.meetingSeriesModel
      .find({
        status: SERIES_STATUS.ACTIVE,
        generationComplete: true,
      })
      .select('_id')
      .limit(limit)
      .lean<{ _id: string }[]>()
      .exec();

    return rows.map((row) => row._id);
  }

  async createSeries(data: NewSeries): Promise<MeetingSeries> {
    const doc = await this.meetingSeriesModel.create(data);

    return doc.toObject() as MeetingSeries;
  }

  updateGuarded(id: string, hostId: string, set: Record<string, unknown>) {
    return this.meetingSeriesModel
      .findOneAndUpdate(
        { _id: id, hostId, status: SERIES_STATUS.ACTIVE },
        { $set: set, $inc: { version: 1 } },
        { new: true, runValidators: true },
      )
      .lean<MeetingSeries>()
      .exec();
  }

  cancelSeries(id: string, hostId: string) {
    return this.meetingSeriesModel
      .findOneAndUpdate(
        { _id: id, hostId, status: SERIES_STATUS.ACTIVE },
        {
          $set: {
            status: SERIES_STATUS.CANCELLED,
            cancelledAt: new Date(),
          },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<MeetingSeries>()
      .exec();
  }

  async setGeneratedThrough(
    id: string,
    through: string,
    complete: boolean,
  ): Promise<void> {
    await this.meetingSeriesModel.updateOne(
      { _id: id },
      { $set: { generatedThrough: through, generationComplete: complete } },
    );
  }

  async markCompleted(id: string): Promise<void> {
    await this.meetingSeriesModel.updateOne(
      { _id: id, status: SERIES_STATUS.ACTIVE },
      { $set: { status: SERIES_STATUS.COMPLETED } },
    );
  }

  async addInvitee(
    id: string,
    hostId: string,
    invitee: { email: string; message: string | null },
    max: number,
  ): Promise<boolean> {
    const result = await this.meetingSeriesModel.updateOne(
      {
        _id: id,
        hostId,
        status: SERIES_STATUS.ACTIVE,
        'invitees.email': { $ne: invitee.email },
        $expr: { $lt: [{ $size: '$invitees' }, max] },
      },
      {
        $push: {
          invitees: {
            email: invitee.email,
            message: invitee.message,
            addedAt: new Date(),
          },
        },
      },
    );

    return result.modifiedCount === 1;
  }

  async removeInvitee(
    id: string,
    hostId: string,
    email: string,
  ): Promise<boolean> {
    const result = await this.meetingSeriesModel.updateOne(
      { _id: id, hostId, status: SERIES_STATUS.ACTIVE },
      { $pull: { invitees: { email } } },
    );

    return result.modifiedCount === 1;
  }

  async existingOccurrenceDates(
    seriesId: string,
    dates: string[],
  ): Promise<Set<string>> {
    if (dates.length === 0) {
      return new Set();
    }

    const rows = await this.meetingModel
      .find({ seriesId, occurrenceDate: { $in: dates } })
      .select('occurrenceDate')
      .lean<{ occurrenceDate: string }[]>()
      .exec();

    return new Set(rows.map((row) => row.occurrenceDate));
  }

  async insertOccurrence(data: NewOccurrence): Promise<Meeting | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        const doc = await this.meetingModel.create({
          ...data,
          code: generateMeetingCode(),
        });

        return doc.toObject() as Meeting;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }

        if (keyPatternOf(error)?.occurrenceDate !== undefined) {
          return null;
        }

        if (attempt >= CODE_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  findFutureOccurrences(seriesId: string, now: Date) {
    return this.meetingModel
      .find({
        seriesId,
        status: MEETING_STATUS.SCHEDULED,
        scheduledStartAt: { $gt: now },
      })
      .sort({ scheduledStartAt: 1 })
      .lean<Meeting[]>()
      .exec();
  }

  findOccurrences(
    seriesId: string,
    status: MeetingStatus | undefined,
    skip: number,
    take: number,
  ) {
    return this.meetingModel
      .find({ seriesId, ...(status ? { status } : {}) })
      .sort({ scheduledStartAt: 1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Meeting[]>()
      .exec();
  }

  countOccurrences(seriesId: string, status: MeetingStatus | undefined) {
    return this.meetingModel
      .countDocuments({ seriesId, ...(status ? { status } : {}) })
      .exec();
  }

  countOpenOccurrences(seriesId: string) {
    return this.meetingModel
      .countDocuments({
        seriesId,
        status: {
          $in: [MEETING_STATUS.SCHEDULED, MEETING_STATUS.LIVE],
        },
      })
      .exec();
  }

  async applyToFuture(
    seriesId: string,
    now: Date,
    set: Record<string, unknown>,
  ): Promise<void> {
    await this.meetingModel.updateMany(
      {
        seriesId,
        status: MEETING_STATUS.SCHEDULED,
        scheduledStartAt: { $gt: now },
        seriesException: { $ne: true },
      },
      { $set: set },
    );
  }

  async shiftOccurrence(id: string, start: Date, end: Date): Promise<void> {
    const updated = await this.meetingModel
      .findOneAndUpdate(
        { _id: id, status: MEETING_STATUS.SCHEDULED },
        {
          $set: {
            scheduledStartAt: start,
            scheduledEndAt: end,
            hostReminderSentAt: null,
          },
          $inc: { scheduleVersion: 1 },
        },
        { new: true },
      )
      .select('scheduleVersion')
      .lean<{ scheduleVersion: number }>()
      .exec();

    if (!updated) {
      return;
    }

    await this.invitationModel.updateMany(
      { meetingId: id },
      {
        $set: {
          scheduleNotifiedVersion: updated.scheduleVersion,
          reminderSentAt: null,
        },
      },
    );
  }

  async cancelFutureOccurrences(seriesId: string): Promise<number> {
    const now = new Date();

    const result = await this.meetingModel.updateMany(
      { seriesId, status: MEETING_STATUS.SCHEDULED },
      {
        $set: {
          status: MEETING_STATUS.CANCELLED,
          cancelledAt: now,
          cancelNotifiedAt: now,
        },
      },
    );

    return result.modifiedCount;
  }

  async copyInviteesToMeeting(
    meetingId: string,
    hostId: string,
    invitees: InviteeCopy[],
  ): Promise<void> {
    if (invitees.length === 0) {
      return;
    }

    try {
      await this.invitationModel.insertMany(
        invitees.map((invitee) => ({
          meetingId,
          invitedBy: hostId,
          email: invitee.email,
          userId: invitee.userId,
          message: invitee.message,
        })),
        { ordered: false },
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }

  async copyInviteeToMeetings(
    meetings: MeetingStub[],
    hostId: string,
    invitee: InviteeCopy,
  ): Promise<void> {
    const byVersion = new Map<number, string[]>();

    for (const meeting of meetings) {
      const version = meeting.scheduleVersion ?? 0;
      byVersion.set(version, [...(byVersion.get(version) ?? []), meeting._id]);
    }

    for (const [version, ids] of byVersion) {
      await this.invitationModel.updateMany(
        {
          meetingId: { $in: ids },
          email: invitee.email,
          status: INVITATION_STATUS.REVOKED,
        },
        {
          $set: {
            status: INVITATION_STATUS.PENDING,
            userId: invitee.userId,
            message: invitee.message,
            sendCount: 0,
            lastSentAt: null,
            acceptedAt: null,
            revokedAt: null,
            reminderSentAt: null,
            cancelNotifiedAt: null,
            expireAt: null,
            scheduleNotifiedVersion: version,
          },
        },
      );

      try {
        await this.invitationModel.insertMany(
          ids.map((meetingId) => ({
            meetingId,
            invitedBy: hostId,
            email: invitee.email,
            userId: invitee.userId,
            message: invitee.message,
            scheduleNotifiedVersion: version,
          })),
          { ordered: false },
        );
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }
  }

  async revokeInvitee(meetingIds: string[], email: string): Promise<void> {
    if (meetingIds.length === 0) {
      return;
    }

    await this.invitationModel.updateMany(
      {
        meetingId: { $in: meetingIds },
        email,
        status: {
          $in: [INVITATION_STATUS.PENDING, INVITATION_STATUS.ACCEPTED],
        },
      },
      { $set: { status: INVITATION_STATUS.REVOKED, revokedAt: new Date() } },
    );
  }

  findHost(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('email emailVerifiedAt firstName lastName timezone status')
      .lean<SeriesHost>()
      .exec();
  }

  async findUserIdsByEmails(emails: string[]): Promise<Map<string, string>> {
    if (emails.length === 0) {
      return new Map();
    }

    const users = await this.userModel
      .find({ email: { $in: emails }, deletedAt: null })
      .select('email')
      .lean<{ _id: string; email: string }[]>()
      .exec();

    return new Map(users.map((user) => [user.email, user._id]));
  }

  async resolveInvitees(invitees: SeriesInvitee[]): Promise<InviteeCopy[]> {
    const users = await this.findUserIdsByEmails(
      invitees.map((invitee) => invitee.email),
    );

    return invitees.map((invitee) => ({
      email: invitee.email,
      userId: users.get(invitee.email) ?? null,
      message: invitee.message ?? null,
    }));
  }

  async removeInviteeEverywhere(email: string): Promise<number> {
    const result = await this.meetingSeriesModel.updateMany(
      { 'invitees.email': email },
      { $pull: { invitees: { email } } },
    );

    return result.modifiedCount;
  }

  async clearDescriptions(hostId: string): Promise<number> {
    const result = await this.meetingSeriesModel.updateMany(
      { hostId, description: { $ne: null } },
      { $set: { description: null } },
    );

    return result.modifiedCount;
  }
}
