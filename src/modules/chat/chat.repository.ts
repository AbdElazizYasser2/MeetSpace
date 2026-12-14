import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isDuplicateKeyError } from '../../common/utils/mongo-error.util';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import type { ChatMessageDocument } from './schemas/chat-message.schema';
import { ChatMessage } from './schemas/chat-message.schema';

interface NewMessage {
  meetingId: string;
  senderId: string;
  recipientId: string | null;
  content: string;
  clientMessageId: string | null;
  expireAt: Date;
}

@Injectable()
export class ChatRepository {
  constructor(
    @InjectModel(ChatMessage.name, DATABASE_CONNECTION_NAME)
    private readonly messageModel: Model<ChatMessageDocument>,

    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async insert(
    data: NewMessage,
  ): Promise<{ message: ChatMessage; duplicate: boolean }> {
    try {
      const doc = await this.messageModel.create(data);

      return { message: doc.toObject() as ChatMessage, duplicate: false };
    } catch (error) {
      if (isDuplicateKeyError(error) && data.clientMessageId) {
        const existing = await this.messageModel
          .findOne({
            meetingId: data.meetingId,
            senderId: data.senderId,
            clientMessageId: data.clientMessageId,
          })
          .lean<ChatMessage>()
          .exec();

        if (existing) {
          return { message: existing, duplicate: true };
        }
      }

      throw error;
    }
  }

  findInMeeting(id: string, meetingId: string) {
    return this.messageModel
      .findOne({ _id: id, meetingId, deletedAt: null })
      .lean<ChatMessage>()
      .exec();
  }

  findVisible(
    meetingId: string,
    userId: string,
    since: Date,
    cursor: { createdAt: Date; id: string } | null,
    limit: number,
  ) {
    const conditions: Record<string, unknown>[] = [
      { meetingId, deletedAt: null, createdAt: { $gte: since } },
      {
        $or: [
          { recipientId: null },
          { recipientId: userId },
          { senderId: userId },
        ],
      },
    ];

    if (cursor) {
      conditions.push({
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
        ],
      });
    }

    return this.messageModel
      .find({ $and: conditions })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean<ChatMessage[]>()
      .exec();
  }

  async softDelete(id: string, deletedBy: string): Promise<boolean> {
    const result = await this.messageModel.updateOne(
      { _id: id, deletedAt: null },
      { $set: { content: '', deletedAt: new Date(), deletedBy } },
    );

    return result.modifiedCount === 1;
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

  async scrubBySender(userId: string): Promise<number> {
    const result = await this.messageModel.updateMany(
      { senderId: userId, deletedAt: null },
      { $set: { content: '', deletedAt: new Date(), deletedBy: userId } },
    );

    return result.modifiedCount;
  }
}
