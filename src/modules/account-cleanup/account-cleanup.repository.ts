import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import { MAX_ATTEMPTS } from './account-cleanup.constants';
import type { AccountDeletionDocument } from './schemas/account-deletion.schema';
import { AccountDeletion } from './schemas/account-deletion.schema';

@Injectable()
export class AccountCleanupRepository {
  constructor(
    @InjectModel(AccountDeletion.name, DATABASE_CONNECTION_NAME)
    private readonly deletionModel: Model<AccountDeletionDocument>,
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async createIfAbsent(userId: string): Promise<void> {
    await this.deletionModel.updateOne(
      { _id: userId },
      { $setOnInsert: { requestedAt: new Date() } },
      { upsert: true },
    );
  }

  find(userId: string) {
    return this.deletionModel
      .findOne({ _id: userId })
      .lean<AccountDeletion>()
      .exec();
  }

  async markStep(userId: string, step: string): Promise<void> {
    await this.deletionModel.updateOne(
      { _id: userId },
      { $addToSet: { completedSteps: step } },
    );
  }

  async recordFailure(userId: string, message: string): Promise<number> {
    const updated = await this.deletionModel
      .findOneAndUpdate(
        { _id: userId },
        { $inc: { attempts: 1 }, $set: { lastError: message.slice(0, 500) } },
        { new: true },
      )
      .select('attempts')
      .lean<{ attempts: number }>()
      .exec();

    return updated?.attempts ?? 0;
  }

  async complete(userId: string, expireAt: Date): Promise<void> {
    await this.deletionModel.updateOne(
      { _id: userId },
      { $set: { completedAt: new Date(), expireAt, lastError: null } },
    );
  }

  async remove(userId: string): Promise<void> {
    await this.deletionModel.deleteOne({ _id: userId });
  }

  findIncomplete(updatedBefore: Date, limit: number) {
    return this.deletionModel
      .find({
        completedAt: null,
        updatedAt: { $lt: updatedBefore },
        attempts: { $lt: MAX_ATTEMPTS },
      })
      .sort({ updatedAt: 1 })
      .limit(limit)
      .lean<AccountDeletion[]>()
      .exec();
  }

  async isDeleted(userId: string): Promise<boolean> {
    const user = await this.userModel
      .findOne({ _id: userId })
      .select('+deletedAt')
      .lean<{ deletedAt: Date | null }>()
      .exec();

    return Boolean(user?.deletedAt);
  }

  findPending(stuckOnly: boolean, skip: number, take: number) {
    return this.deletionModel
      .find(this.pendingFilter(stuckOnly))
      .sort({ requestedAt: 1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<AccountDeletion[]>()
      .exec();
  }

  countPending(stuckOnly: boolean) {
    return this.deletionModel
      .countDocuments(this.pendingFilter(stuckOnly))
      .exec();
  }

  async resetForRetry(userId: string): Promise<boolean> {
    const result = await this.deletionModel.updateOne(
      { _id: userId, completedAt: null },
      { $set: { attempts: 0, lastError: null } },
    );

    return result.matchedCount === 1;
  }

  private pendingFilter(stuckOnly: boolean) {
    return {
      completedAt: null,
      ...(stuckOnly ? { attempts: { $gte: MAX_ATTEMPTS } } : {}),
    };
  }
}
