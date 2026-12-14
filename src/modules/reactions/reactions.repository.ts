import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { ReactionSummaryDocument } from './schemas/reaction-summary.schema';
import { ReactionSummary } from './schemas/reaction-summary.schema';

@Injectable()
export class ReactionsRepository {
  constructor(
    @InjectModel(ReactionSummary.name, DATABASE_CONNECTION_NAME)
    private readonly summaryModel: Model<ReactionSummaryDocument>,
  ) {}

  async save(
    meetingId: string,
    reactions: Record<string, number>,
    totalReactions: number,
    handRaises: number,
  ): Promise<void> {
    await this.summaryModel.updateOne(
      { _id: meetingId },
      { $set: { reactions, totalReactions, handRaises } },
      { upsert: true },
    );
  }

  find(meetingId: string) {
    return this.summaryModel
      .findOne({ _id: meetingId })
      .lean<ReactionSummary>()
      .exec();
  }
}
