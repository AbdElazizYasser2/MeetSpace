import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';
import { RECORDING_STATUS } from '../../../common/constants/recordings.constant';
import { Meeting } from '../../meetings/schemas/meeting.schema';
import { User } from '../../users/schemas/users.schema';

export type RecordingDocument = HydratedDocument<Recording>;

@Schema({ timestamps: true, versionKey: false, collection: 'recordings' })
export class Recording {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ type: String, ref: Meeting.name, required: true })
  meetingId: string;

  @Prop({ type: String, ref: User.name, required: true })
  hostId: string;

  @Prop({ type: String, ref: User.name, required: true })
  startedBy: string;

  @Prop({
    type: String,
    enum: Object.values(RECORDING_STATUS),
    default: RECORDING_STATUS.STARTING,
  })
  status: RecordingStatus;

  @Prop({ type: Boolean, required: true })
  active: boolean;

  @Prop({ type: String, default: null })
  egressId: string | null;

  @Prop({ type: String, required: true })
  fileKey: string;

  @Prop({ type: Number, default: null, min: 0 })
  sizeBytes: number | null;

  @Prop({ type: Number, default: null, min: 0 })
  durationSeconds: number | null;

  @Prop({ type: Date, default: null })
  recordingStartedAt: Date | null;

  @Prop({ type: Date, default: null })
  endedAt: Date | null;

  @Prop({ type: String, default: null })
  endReason: string | null;

  @Prop({ type: String, default: null, maxlength: 500 })
  errorMessage: string | null;

  @Prop({ type: Boolean, default: false })
  shared: boolean;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const RecordingSchema = SchemaFactory.createForClass(Recording);

RecordingSchema.index(
  { meetingId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);

RecordingSchema.index({ meetingId: 1, createdAt: -1 });
RecordingSchema.index({ hostId: 1, createdAt: -1 });

RecordingSchema.index(
  { egressId: 1 },
  { partialFilterExpression: { egressId: { $type: 'string' } } },
);

RecordingSchema.index(
  { updatedAt: 1 },
  { partialFilterExpression: { active: true } },
);

RecordingSchema.index({ status: 1, expiresAt: 1 });
RecordingSchema.index({ status: 1, createdAt: -1 });
RecordingSchema.index({ createdAt: -1 });
