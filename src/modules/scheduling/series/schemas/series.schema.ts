import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';

import type {
  RecurrenceFrequency,
  SeriesStatus,
} from '../../../../common/constants/series.constant';
import {
  RECURRENCE_FREQUENCY,
  SERIES_STATUS,
} from '../../../../common/constants/series.constant';

import {
  MeetingSettings,
  MeetingSettingsSchema,
} from '../../../meetings/schemas/meeting.schema';
import { User } from '../../../users/schemas/users.schema';

export type MeetingSeriesDocument = HydratedDocument<MeetingSeries>;

@Schema({ _id: false, versionKey: false })
export class SeriesRecurrence {
  @Prop({
    type: String,
    enum: Object.values(RECURRENCE_FREQUENCY),
    required: true,
  })
  frequency: RecurrenceFrequency;

  @Prop({ type: Number, default: 1, min: 1, max: 12 })
  interval: number;

  @Prop({ type: [Number], default: [] })
  daysOfWeek: number[];

  @Prop({ type: String, default: null })
  until: string | null;

  @Prop({ type: Number, default: null })
  count: number | null;
}

export const SeriesRecurrenceSchema =
  SchemaFactory.createForClass(SeriesRecurrence);

@Schema({ _id: false, versionKey: false })
export class SeriesInvitee {
  @Prop({
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
  })
  email: string;

  @Prop({ type: String, default: null, maxlength: 500 })
  message: string | null;

  @Prop({ type: Date, default: () => new Date() })
  addedAt: Date;
}

export const SeriesInviteeSchema = SchemaFactory.createForClass(SeriesInvitee);

@Schema({ timestamps: true, versionKey: false, collection: 'meeting_series' })
export class MeetingSeries {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: User.name, required: true })
  hostId: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 200 })
  title: string;

  @Prop({ type: String, default: null, maxlength: 2000 })
  description: string | null;

  @Prop({ type: String, required: true })
  timezone: string;

  @Prop({ type: String, required: true })
  startDate: string;

  @Prop({ type: String, required: true })
  startTime: string;

  @Prop({ type: Number, required: true, min: 5, max: 1440 })
  durationMinutes: number;

  @Prop({ type: SeriesRecurrenceSchema, required: true })
  recurrence: SeriesRecurrence;

  @Prop({ type: MeetingSettingsSchema, default: () => ({}) })
  settings: MeetingSettings;

  @Prop({ type: [SeriesInviteeSchema], default: [] })
  invitees: SeriesInvitee[];

  @Prop({
    type: String,
    enum: Object.values(SERIES_STATUS),
    default: SERIES_STATUS.ACTIVE,
  })
  status: SeriesStatus;

  @Prop({ type: Number, default: 0, min: 0 })
  version: number;

  @Prop({ type: String, default: null })
  generatedThrough: string | null;

  @Prop({ type: Boolean, default: false })
  generationComplete: boolean;

  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const MeetingSeriesSchema = SchemaFactory.createForClass(MeetingSeries);

MeetingSeriesSchema.index({ hostId: 1, createdAt: -1 });
MeetingSeriesSchema.index({ hostId: 1, status: 1 });

MeetingSeriesSchema.index({
  status: 1,
  generationComplete: 1,
  generatedThrough: 1,
});

MeetingSeriesSchema.index({ 'invitees.email': 1 });
