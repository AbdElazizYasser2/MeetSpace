import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Meeting } from '../../meetings/schemas/meeting.schema';
import { User } from '../../users/schemas/users.schema';

export type ChatMessageDocument = HydratedDocument<ChatMessage>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
  collection: 'chat_messages',
})
export class ChatMessage {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: Meeting.name, required: true })
  meetingId: string;

  @Prop({ type: String, ref: User.name, required: true })
  senderId: string;

  @Prop({ type: String, ref: User.name, default: null })
  recipientId: string | null;

  @Prop({ type: String, default: '', maxlength: 2000 })
  content: string;

  @Prop({ type: String, default: null })
  clientMessageId: string | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  @Prop({ type: String, default: null })
  deletedBy: string | null;

  @Prop({ type: Date, required: true })
  expireAt: Date;

  createdAt: Date;
}

export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);

ChatMessageSchema.index({ meetingId: 1, createdAt: -1, _id: -1 });
ChatMessageSchema.index(
  { meetingId: 1, senderId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
  },
);
ChatMessageSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
ChatMessageSchema.index({ senderId: 1 });
