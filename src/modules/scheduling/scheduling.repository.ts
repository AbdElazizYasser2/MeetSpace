import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { INVITATION_STATUS } from '../../common/constants/invitations.constant';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { USER_STATUS } from '../../common/constants/users.constant';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { InvitationDocument } from '../invitations/schemas/invitation.schema';
import { Invitation } from '../invitations/schemas/invitation.schema';
import type { MeetingDocument } from '../meetings/schemas/meeting.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type { HostRecipient } from './helpers/scheduling.types';

const ACTIVE_INVITATION = {
  $in: [INVITATION_STATUS.PENDING, INVITATION_STATUS.ACCEPTED],
};

function notNotifiedOf(version: number) {
  return {
    $or: [
      { scheduleNotifiedVersion: { $lt: version } },
      { scheduleNotifiedVersion: { $exists: false } },
    ],
  };
}

@Injectable()
export class SchedulingRepository {
  constructor(
    @InjectModel(Meeting.name, DATABASE_CONNECTION_NAME)
    private readonly meetingModel: Model<MeetingDocument>,

    @InjectModel(Invitation.name, DATABASE_CONNECTION_NAME)
    private readonly invitationModel: Model<InvitationDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findHost(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null, status: USER_STATUS.ACTIVE })
      .select('email firstName lastName timezone')
      .lean<HostRecipient>()
      .exec();
  }

  findMeetingsToRemind(now: Date, until: Date, limit: number) {
    return this.meetingModel
      .find({
        status: MEETING_STATUS.SCHEDULED,
        scheduledStartAt: { $gt: now, $lte: until },
        scheduleChangedAt: null,
      })
      .sort({ scheduledStartAt: 1 })
      .limit(limit)
      .lean<Meeting[]>()
      .exec();
  }

  async claimHostReminder(meetingId: string): Promise<boolean> {
    const result = await this.meetingModel.updateOne(
      { _id: meetingId, hostReminderSentAt: null },
      { $set: { hostReminderSentAt: new Date() } },
    );

    return result.modifiedCount === 1;
  }

  async releaseHostReminder(meetingId: string): Promise<void> {
    await this.meetingModel.updateOne(
      { _id: meetingId },
      { $set: { hostReminderSentAt: null } },
    );
  }

  findInvitationsToRemind(meetingId: string) {
    return this.invitationModel
      .find({ meetingId, status: ACTIVE_INVITATION, reminderSentAt: null })
      .lean<Invitation[]>()
      .exec();
  }

  async claimInvitationReminder(id: string): Promise<boolean> {
    const result = await this.invitationModel.updateOne(
      { _id: id, reminderSentAt: null },
      { $set: { reminderSentAt: new Date() } },
    );

    return result.modifiedCount === 1;
  }

  async releaseInvitationReminder(id: string): Promise<void> {
    await this.invitationModel.updateOne(
      { _id: id },
      { $set: { reminderSentAt: null } },
    );
  }

  async resetReminders(meetingId: string): Promise<void> {
    await this.invitationModel.updateMany(
      { meetingId },
      { $set: { reminderSentAt: null } },
    );
  }

  findMeetingsWithPendingChange(cutoff: Date, limit: number) {
    return this.meetingModel
      .find({
        status: MEETING_STATUS.SCHEDULED,
        scheduleChangedAt: { $ne: null, $lte: cutoff },
      })
      .sort({ scheduleChangedAt: 1 })
      .limit(limit)
      .lean<Meeting[]>()
      .exec();
  }

  findInvitationsToNotifyChange(meetingId: string, version: number) {
    return this.invitationModel
      .find({ meetingId, status: ACTIVE_INVITATION, ...notNotifiedOf(version) })
      .lean<Invitation[]>()
      .exec();
  }

  async claimChangeNotice(id: string, version: number): Promise<boolean> {
    const result = await this.invitationModel.updateOne(
      { _id: id, ...notNotifiedOf(version) },
      { $set: { scheduleNotifiedVersion: version } },
    );

    return result.modifiedCount === 1;
  }

  async releaseChangeNotice(
    id: string,
    version: number,
    previous: number,
  ): Promise<void> {
    await this.invitationModel.updateOne(
      { _id: id, scheduleNotifiedVersion: version },
      { $set: { scheduleNotifiedVersion: previous } },
    );
  }

  async clearScheduleChange(meetingId: string, version: number): Promise<void> {
    await this.meetingModel.updateOne(
      { _id: meetingId, scheduleVersion: version },
      { $set: { scheduleChangedAt: null } },
    );
  }

  findCancelledToNotify(since: Date, limit: number) {
    return this.meetingModel
      .find({
        status: MEETING_STATUS.CANCELLED,
        cancelNotifiedAt: null,
        cancelledAt: { $gte: since },
      })
      .sort({ cancelledAt: 1 })
      .limit(limit)
      .lean<Meeting[]>()
      .exec();
  }

  findInvitationsToNotifyCancel(meetingId: string) {
    return this.invitationModel
      .find({ meetingId, status: ACTIVE_INVITATION, cancelNotifiedAt: null })
      .lean<Invitation[]>()
      .exec();
  }

  async claimCancelNotice(id: string): Promise<boolean> {
    const result = await this.invitationModel.updateOne(
      { _id: id, cancelNotifiedAt: null },
      { $set: { cancelNotifiedAt: new Date() } },
    );

    return result.modifiedCount === 1;
  }

  async releaseCancelNotice(id: string): Promise<void> {
    await this.invitationModel.updateOne(
      { _id: id },
      { $set: { cancelNotifiedAt: null } },
    );
  }

  async markCancelNotified(meetingId: string): Promise<void> {
    await this.meetingModel.updateOne(
      { _id: meetingId, cancelNotifiedAt: null },
      { $set: { cancelNotifiedAt: new Date() } },
    );
  }

  async expireOverdue(endedBefore: Date): Promise<number> {
    const result = await this.meetingModel.updateMany(
      {
        status: MEETING_STATUS.SCHEDULED,
        scheduledEndAt: { $lt: endedBefore },
      },
      { $set: { status: MEETING_STATUS.MISSED, missedAt: new Date() } },
    );

    return result.modifiedCount;
  }

  async expireUnscheduled(createdBefore: Date): Promise<number> {
    const result = await this.meetingModel.updateMany(
      {
        status: MEETING_STATUS.SCHEDULED,
        scheduledStartAt: null,
        createdAt: { $lt: createdBefore },
      },
      { $set: { status: MEETING_STATUS.MISSED, missedAt: new Date() } },
    );

    return result.modifiedCount;
  }

  async findRecentlyClosedIds(since: Date, limit: number): Promise<string[]> {
    const pick = (filter: Record<string, unknown>) =>
      this.meetingModel
        .find(filter)
        .select('_id')
        .limit(limit)
        .lean<{ _id: string }[]>()
        .exec();

    const [ended, cancelled, missed] = await Promise.all([
      pick({ status: MEETING_STATUS.ENDED, endedAt: { $gte: since } }),
      pick({ status: MEETING_STATUS.CANCELLED, cancelledAt: { $gte: since } }),
      pick({ status: MEETING_STATUS.MISSED, missedAt: { $gte: since } }),
    ]);

    return [...ended, ...cancelled, ...missed].map((meeting) => meeting._id);
  }

  async stampRetention(meetingIds: string[], expireAt: Date): Promise<number> {
    if (meetingIds.length === 0) {
      return 0;
    }

    const result = await this.invitationModel.updateMany(
      { meetingId: { $in: meetingIds }, expireAt: null },
      { $set: { expireAt } },
    );

    return result.modifiedCount;
  }
}
