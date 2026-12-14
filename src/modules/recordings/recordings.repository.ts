import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { RecordingStatus } from '../../common/constants/recordings.constant';
import {
  OPEN_RECORDING_STATUSES,
  RECORDING_STATUS,
} from '../../common/constants/recordings.constant';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type { RecordingDocument } from './schemas/recording.schema';
import { Recording } from './schemas/recording.schema';

@Injectable()
export class RecordingsRepository {
  constructor(
    @InjectModel(Recording.name, DATABASE_CONNECTION_NAME)
    private readonly recordingModel: Model<RecordingDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findById(id: string) {
    return this.recordingModel.findOne({ _id: id }).lean<Recording>().exec();
  }

  findByEgressId(egressId: string) {
    return this.recordingModel.findOne({ egressId }).lean<Recording>().exec();
  }

  findActiveByMeeting(meetingId: string) {
    return this.recordingModel
      .findOne({ meetingId, active: true })
      .lean<Recording>()
      .exec();
  }

  countStoredByHost(hostId: string) {
    return this.recordingModel
      .countDocuments({ hostId, status: { $ne: RECORDING_STATUS.DELETED } })
      .exec();
  }

  findManyForHost(
    hostId: string,
    status: RecordingStatus | undefined,
    skip: number,
    take: number,
  ) {
    return this.recordingModel
      .find(this.hostFilter(hostId, status))
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Recording[]>()
      .exec();
  }

  countManyForHost(hostId: string, status: RecordingStatus | undefined) {
    return this.recordingModel
      .countDocuments(this.hostFilter(hostId, status))
      .exec();
  }

  findManyForMeeting(
    meetingId: string,
    scope: 'ALL' | 'SHARED',
    skip: number,
    take: number,
  ) {
    return this.recordingModel
      .find(this.meetingFilter(meetingId, scope))
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<Recording[]>()
      .exec();
  }

  countManyForMeeting(meetingId: string, scope: 'ALL' | 'SHARED') {
    return this.recordingModel
      .countDocuments(this.meetingFilter(meetingId, scope))
      .exec();
  }

  findStartingWithoutEgress(before: Date, limit: number) {
    return this.recordingModel
      .find({
        active: true,
        status: RECORDING_STATUS.STARTING,
        egressId: null,
        createdAt: { $lt: before },
      })
      .limit(limit)
      .lean<Recording[]>()
      .exec();
  }

  findStaleOpen(before: Date, limit: number) {
    return this.recordingModel
      .find({
        active: true,
        egressId: { $ne: null },
        updatedAt: { $lt: before },
      })
      .sort({ updatedAt: 1 })
      .limit(limit)
      .lean<Recording[]>()
      .exec();
  }

  findExpired(now: Date, limit: number) {
    return this.recordingModel
      .find({ status: RECORDING_STATUS.COMPLETED, expiresAt: { $lt: now } })
      .sort({ expiresAt: 1 })
      .limit(limit)
      .lean<Recording[]>()
      .exec();
  }

  findHost(userId: string) {
    return this.userModel
      .findOne({ _id: userId, deletedAt: null })
      .select('email firstName')
      .lean<{ email: string; firstName: string }>()
      .exec();
  }

  async insertStarting(data: {
    id: string;
    meetingId: string;
    hostId: string;
    startedBy: string;
    fileKey: string;
  }): Promise<Recording | null> {
    try {
      const doc = await this.recordingModel.create({
        _id: data.id,
        meetingId: data.meetingId,
        hostId: data.hostId,
        startedBy: data.startedBy,
        fileKey: data.fileKey,
        status: RECORDING_STATUS.STARTING,
        active: true,
      });

      return doc.toObject() as Recording;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return null;
      }
      throw error;
    }
  }

  async attachEgress(id: string, egressId: string): Promise<boolean> {
    const result = await this.recordingModel.updateOne(
      { _id: id, status: RECORDING_STATUS.STARTING, egressId: null },
      { $set: { egressId } },
    );

    return result.modifiedCount === 1;
  }

  async markActive(id: string, at: Date): Promise<boolean> {
    const result = await this.recordingModel.updateOne(
      { _id: id, status: RECORDING_STATUS.STARTING },
      { $set: { status: RECORDING_STATUS.ACTIVE, recordingStartedAt: at } },
    );

    return result.modifiedCount === 1;
  }

  transition(
    id: string,
    from: RecordingStatus[],
    set: Record<string, unknown>,
  ) {
    return this.recordingModel
      .findOneAndUpdate(
        { _id: id, status: { $in: from } },
        { $set: set },
        { new: true },
      )
      .lean<Recording>()
      .exec();
  }

  finalize(id: string, set: Record<string, unknown>) {
    return this.transition(id, OPEN_RECORDING_STATUSES, {
      ...set,
      active: false,
    });
  }

  async setShared(id: string, hostId: string, shared: boolean) {
    return this.recordingModel
      .findOneAndUpdate(
        { _id: id, hostId, status: { $ne: RECORDING_STATUS.DELETED } },
        { $set: { shared } },
        { new: true },
      )
      .lean<Recording>()
      .exec();
  }

  markDeleted(id: string) {
    return this.transition(
      id,
      [
        RECORDING_STATUS.COMPLETED,
        RECORDING_STATUS.FAILED,
        RECORDING_STATUS.ABORTED,
      ],
      {
        status: RECORDING_STATUS.DELETED,
        deletedAt: new Date(),
        shared: false,
      },
    );
  }

  private hostFilter(hostId: string, status: RecordingStatus | undefined) {
    return {
      hostId,
      status: status ?? { $ne: RECORDING_STATUS.DELETED },
    };
  }

  private meetingFilter(meetingId: string, scope: 'ALL' | 'SHARED') {
    return scope === 'ALL'
      ? { meetingId, status: { $ne: RECORDING_STATUS.DELETED } }
      : { meetingId, status: RECORDING_STATUS.COMPLETED, shared: true };
  }
}
