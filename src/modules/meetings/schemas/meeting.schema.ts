import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { User } from '../../users/schemas/users.schema';
import {
  DEFAULT_MAX_PARTICIPANTS,
  MAX_PARTICIPANTS_LIMIT,
} from '../helpers/meetings.constants';

export type MeetingDocument = HydratedDocument<Meeting>;

@Schema({ _id: false, versionKey: false })
export class MeetingSettings {
  @Prop({ type: Boolean, default: true })
  waitingRoomEnabled: boolean;

  @Prop({ type: Boolean, default: false })
  muteOnEntry: boolean;

  @Prop({ type: Boolean, default: true })
  chatEnabled: boolean;

  @Prop({ type: Boolean, default: false })
  recordingAllowed: boolean;

  @Prop({
    type: Number,
    default: DEFAULT_MAX_PARTICIPANTS,
    min: 2,
    max: MAX_PARTICIPANTS_LIMIT,
  })
  maxParticipants: number;
}

export const MeetingSettingsSchema =
  SchemaFactory.createForClass(MeetingSettings);

@Schema({ timestamps: true, versionKey: false, collection: 'meetings' })
export class Meeting {
  // نفس id الغرفة في LiveKit
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: User.name, required: true })
  hostId: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 200 })
  title: string;

  @Prop({ type: String, default: null, maxlength: 2000 })
  description: string | null;

  @Prop({ type: String, required: true, unique: true, lowercase: true })
  code: string;

  @Prop({
    type: String,
    enum: Object.values(MEETING_STATUS),
    default: MEETING_STATUS.SCHEDULED,
  })
  status: MeetingStatus;

  @Prop({ type: Date, default: null })
  scheduledStartAt: Date | null;

  @Prop({ type: Date, default: null })
  scheduledEndAt: Date | null;

  @Prop({ type: Date, default: null })
  startedAt: Date | null;

  @Prop({ type: Date, default: null })
  endedAt: Date | null;

  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  @Prop({ type: MeetingSettingsSchema, default: () => ({}) })
  settings: MeetingSettings;

  @Prop({ type: Number, default: 0, min: 0 })
  scheduleVersion: number;

  @Prop({ type: Date, default: null })
  scheduleChangedAt: Date | null;

  @Prop({ type: Date, default: null })
  hostReminderSentAt: Date | null;

  @Prop({ type: Date, default: null })
  cancelNotifiedAt: Date | null;

  @Prop({ type: Date, default: null })
  missedAt: Date | null;

  @Prop({ type: String, default: null })
  seriesId: string | null;

  @Prop({ type: String, default: null })
  occurrenceDate: string | null;

  @Prop({ type: Boolean, default: false })
  seriesException: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const MeetingSchema = SchemaFactory.createForClass(Meeting);

MeetingSchema.index({ hostId: 1, createdAt: -1 });
MeetingSchema.index({ status: 1, endedAt: -1 });
MeetingSchema.index({ hostId: 1, status: 1, scheduledStartAt: 1 });

MeetingSchema.index({ status: 1, startedAt: 1 });
MeetingSchema.index({ status: 1, scheduledStartAt: 1 });
MeetingSchema.index({ status: 1, scheduledEndAt: 1 });

MeetingSchema.index(
  { status: 1, scheduleChangedAt: 1 },
  { partialFilterExpression: { scheduleChangedAt: { $type: 'date' } } },
);
MeetingSchema.index({ status: 1, cancelledAt: -1 });
MeetingSchema.index({ status: 1, missedAt: -1 });

MeetingSchema.index(
  { seriesId: 1, occurrenceDate: 1 },
  { unique: true, partialFilterExpression: { seriesId: { $type: 'string' } } },
);
MeetingSchema.index(
  { seriesId: 1, status: 1, scheduledStartAt: 1 },
  { partialFilterExpression: { seriesId: { $type: 'string' } } },
);

MeetingSchema.index({ hostId: 1, status: 1, endedAt: -1 });
MeetingSchema.index({ createdAt: -1 });
MeetingSchema.index({ status: 1, createdAt: -1 });
