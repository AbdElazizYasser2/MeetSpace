import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { MeetingDocument } from '../meetings/schemas/meeting.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type { ActivityCursor, ActivityFilter } from './helpers/activity.types';
import type { ActivityLogDocument } from './schemas/activity-log.schema';
import { ActivityLog } from './schemas/activity-log.schema';

@Injectable()
export class ActivityLogsRepository {
  constructor(
    @InjectModel(ActivityLog.name)
    private readonly logModel: Model<ActivityLogDocument>,
    @InjectModel(Meeting.name)
    private readonly meetingModel: Model<MeetingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async insert(data: Omit<ActivityLog, '_id' | 'createdAt'>): Promise<void> {
    await this.logModel.create(data);
  }

  findPage(
    filter: ActivityFilter,
    cursor: ActivityCursor | null,
    limit: number,
  ) {
    const conditions: Record<string, unknown>[] = [this.toQuery(filter)];

    if (cursor) {
      conditions.push({
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
        ],
      });
    }

    return this.logModel
      .find({ $and: conditions })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean<ActivityLog[]>()
      .exec();
  }

  async isHostOf(meetingId: string, hostId: string): Promise<boolean> {
    const meeting = await this.meetingModel
      .findOne({ _id: meetingId, hostId })
      .select('_id')
      .lean<{ _id: string }>()
      .exec();

    return meeting !== null;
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

  private toQuery(filter: ActivityFilter) {
    return {
      ...(filter.meetingId ? { meetingId: filter.meetingId } : {}),
      ...(filter.actorId ? { actorId: filter.actorId } : {}),
      ...(filter.targetUserId ? { targetUserId: filter.targetUserId } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
      ...(filter.actions ? { action: { $in: filter.actions } } : {}),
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
}
