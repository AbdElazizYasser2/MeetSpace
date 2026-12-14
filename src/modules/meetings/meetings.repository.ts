import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { MeetingStatus } from '../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import { generateMeetingCode } from './helpers/meetings.code';
import { CODE_ATTEMPTS } from './helpers/meetings.constants';
import type { MeetingsFilter, NewMeeting } from './helpers/meetings.types';
import type { MeetingDocument } from './schemas/meeting.schema';
import { Meeting } from './schemas/meeting.schema';

type ListParams = MeetingsFilter & { hostId: string };

@Injectable()
export class MeetingsRepository {
  constructor(
    @InjectModel(Meeting.name, DATABASE_CONNECTION_NAME)
    private readonly meetingModel: Model<MeetingDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findById(id: string) {
    return this.meetingModel.findOne({ _id: id }).lean<Meeting>().exec();
  }

  findByCode(code: string) {
    return this.meetingModel.findOne({ code }).lean<Meeting>().exec();
  }

  findForHost(id: string, hostId: string) {
    return this.meetingModel
      .findOne({ _id: id, hostId })
      .lean<Meeting>()
      .exec();
  }

  findMany(params: ListParams, skip: number, take: number) {
    return this.meetingModel
      .find(this.listFilter(params))
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Meeting[]>()
      .exec();
  }

  countMany(params: ListParams) {
    return this.meetingModel.countDocuments(this.listFilter(params)).exec();
  }

  countActiveByHost(hostId: string) {
    return this.meetingModel
      .countDocuments({
        hostId,
        seriesId: null,
        status: { $in: [MEETING_STATUS.SCHEDULED, MEETING_STATUS.LIVE] },
      })
      .exec();
  }

  findHostName(hostId: string) {
    return this.userModel
      .findOne({ _id: hostId })
      .select('firstName lastName')
      .lean<{ firstName: string; lastName: string }>()
      .exec();
  }

  findStaleLiveIds(startedBefore: Date, limit: number) {
    return this.meetingModel
      .find({ status: MEETING_STATUS.LIVE, startedAt: { $lt: startedBefore } })
      .select('_id')
      .limit(limit)
      .lean<{ _id: string }[]>()
      .exec();
  }

  findStatuses(ids: string[]) {
    return this.meetingModel
      .find({ _id: { $in: ids } })
      .select('status')
      .lean<{ _id: string; status: MeetingStatus }[]>()
      .exec();
  }

  findRecentlyEnded(since: Date, limit: number) {
    return this.meetingModel
      .find({ status: MEETING_STATUS.ENDED, endedAt: { $gte: since } })
      .select('_id endedAt')
      .sort({ endedAt: -1 })
      .limit(limit)
      .lean<{ _id: string; endedAt: Date | null }[]>()
      .exec();
  }

  async createWithUniqueCode(data: NewMeeting): Promise<Meeting> {
    for (let attempt = 1; ; attempt++) {
      try {
        const doc = await this.meetingModel.create({
          ...data,
          code: generateMeetingCode(),
        });

        return doc.toObject() as Meeting;
      } catch (error) {
        if (!isDuplicateKeyError(error) || attempt >= CODE_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  transition(
    id: string,
    hostId: string | null,
    from: MeetingStatus,
    set: Record<string, unknown>,
  ) {
    return this.meetingModel
      .findOneAndUpdate(
        { _id: id, ...(hostId ? { hostId } : {}), status: from },
        { $set: set },
        { new: true, runValidators: true },
      )
      .lean<Meeting>()
      .exec();
  }

  updateGuarded(
    id: string,
    hostId: string,
    allowedStatuses: MeetingStatus[],
    set: Record<string, unknown>,
    inc?: Record<string, number>,
  ) {
    return this.meetingModel
      .findOneAndUpdate(
        { _id: id, hostId, status: { $in: allowedStatuses } },
        { $set: set, ...(inc ? { $inc: inc } : {}) },
        { new: true, runValidators: true },
      )
      .lean<Meeting>()
      .exec();
  }

  findByIds(ids: string[]) {
    return this.meetingModel
      .find({ _id: { $in: ids } })
      .lean<Meeting[]>()
      .exec();
  }

  async clearDescriptionsByHost(hostId: string): Promise<number> {
    const result = await this.meetingModel.updateMany(
      { hostId, description: { $ne: null } },
      { $set: { description: null } },
    );

    return result.modifiedCount;
  }

  private listFilter({ hostId, status, from, to }: ListParams) {
    return {
      hostId,
      ...(status ? { status } : {}),
      ...(from || to
        ? {
            scheduledStartAt: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lte: to } : {}),
            },
          }
        : {}),
    };
  }
}
