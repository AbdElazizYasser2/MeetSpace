import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type {
  ParticipantRole,
  ParticipantStatus,
} from '../../../common/constants/participants.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../../common/constants/participants.constant';
import { Meeting } from '../../meetings/schemas/meeting.schema';
import { User } from '../../users/schemas/users.schema';

export type ParticipantDocument = HydratedDocument<Participant>;

@Schema({ timestamps: true, versionKey: false, collection: 'participants' })
export class Participant {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: Meeting.name, required: true })
  meetingId: string;

  @Prop({ type: String, ref: User.name, required: true })
  userId: string;

  @Prop({
    type: String,
    enum: Object.values(PARTICIPANT_ROLE),
    default: PARTICIPANT_ROLE.PARTICIPANT,
  })
  role: ParticipantRole;

  @Prop({
    type: String,
    enum: Object.values(PARTICIPANT_STATUS),
    required: true,
  })
  status: ParticipantStatus;

  @Prop({ type: Date, default: null })
  admittedAt: Date | null;

  @Prop({ type: String, default: null })
  admittedBy: string | null;

  @Prop({ type: Date, default: null })
  lastSeenAt: Date | null;

  @Prop({ type: Date, default: null })
  leftAt: Date | null;

  @Prop({ type: Date, default: null })
  blockedAt: Date | null;

  @Prop({ type: String, default: null })
  blockedBy: string | null;

  @Prop({ type: Date, default: null })
  firstJoinedAt: Date | null;

  @Prop({ type: Date, default: null })
  connectedSince: Date | null;

  @Prop({ type: Date, default: null })
  presenceAt: Date | null;

  @Prop({ type: Number, default: 0, min: 0 })
  totalSeconds: number;

  createdAt: Date;
  updatedAt: Date;
}

export const ParticipantSchema = SchemaFactory.createForClass(Participant);

ParticipantSchema.index({ meetingId: 1, userId: 1 }, { unique: true });
ParticipantSchema.index({ meetingId: 1, status: 1, createdAt: 1 });

ParticipantSchema.index({ userId: 1, admittedAt: -1 });
ParticipantSchema.index({ meetingId: 1, admittedAt: 1 });
