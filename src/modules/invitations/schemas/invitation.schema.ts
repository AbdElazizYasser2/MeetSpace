import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type { InvitationStatus } from '../../../common/constants/invitations.constant';
import { INVITATION_STATUS } from '../../../common/constants/invitations.constant';
import { Meeting } from '../../meetings/schemas/meeting.schema';
import { User } from '../../users/schemas/users.schema';

export type InvitationDocument = HydratedDocument<Invitation>;

@Schema({ timestamps: true, versionKey: false, collection: 'invitations' })
export class Invitation {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: Meeting.name, required: true })
  meetingId: string;

  @Prop({ type: String, ref: User.name, required: true })
  invitedBy: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
  })
  email: string;

  @Prop({ type: String, ref: User.name, default: null })
  userId: string | null;

  @Prop({
    type: String,
    enum: Object.values(INVITATION_STATUS),
    default: INVITATION_STATUS.PENDING,
  })
  status: InvitationStatus;

  @Prop({ type: String, default: null, maxlength: 500 })
  message: string | null;

  @Prop({ type: Number, default: 0, min: 0 })
  sendCount: number;

  @Prop({ type: Date, default: null })
  lastSentAt: Date | null;

  @Prop({ type: Date, default: null })
  acceptedAt: Date | null;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: Date, default: null })
  reminderSentAt: Date | null;

  @Prop({ type: Number, default: 0, min: 0 })
  scheduleNotifiedVersion: number;

  @Prop({ type: Date, default: null })
  cancelNotifiedAt: Date | null;

  @Prop({ type: Date, default: null })
  expireAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const InvitationSchema = SchemaFactory.createForClass(Invitation);

InvitationSchema.index({ meetingId: 1, email: 1 }, { unique: true });
InvitationSchema.index({ meetingId: 1, createdAt: -1 });

InvitationSchema.index({ userId: 1, status: 1 });
InvitationSchema.index({ email: 1, status: 1 });

InvitationSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
