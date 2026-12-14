import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type { ActivityAction } from '../../../common/constants/activity.constant';
import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';

export type ActivityLogDocument = HydratedDocument<ActivityLog>;
export type ActivityMetadata = Record<string, string | number | boolean | null>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
  collection: 'activity_logs',
})
export class ActivityLog {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({
    type: String,
    enum: Object.values(ACTIVITY_ACTION),
    required: true,
    immutable: true,
  })
  action: ActivityAction;

  @Prop({ type: String, default: null, immutable: true })
  actorId: string | null;

  @Prop({ type: String, default: null, immutable: true })
  targetUserId: string | null;

  @Prop({ type: String, default: null, immutable: true })
  meetingId: string | null;

  @Prop({ type: String, default: null, immutable: true })
  entityId: string | null;

  @Prop({ type: Object, default: {}, immutable: true })
  metadata: ActivityMetadata;

  @Prop({ type: Date, required: true, immutable: true })
  expireAt: Date;

  createdAt: Date;
}

export const ActivityLogSchema = SchemaFactory.createForClass(ActivityLog);

ActivityLogSchema.index({ meetingId: 1, createdAt: -1, _id: -1 });
ActivityLogSchema.index({ actorId: 1, createdAt: -1 });
ActivityLogSchema.index({ targetUserId: 1, createdAt: -1 });
ActivityLogSchema.index({ action: 1, createdAt: -1 });
ActivityLogSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
