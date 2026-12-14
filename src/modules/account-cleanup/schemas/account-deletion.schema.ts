import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type AccountDeletionDocument = HydratedDocument<AccountDeletion>;

@Schema({
  timestamps: true,
  versionKey: false,
  collection: 'account_deletions',
})
export class AccountDeletion {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: Date, default: () => new Date() })
  requestedAt: Date;

  @Prop({ type: [String], default: [] })
  completedSteps: string[];

  @Prop({ type: Number, default: 0, min: 0 })
  attempts: number;

  @Prop({ type: String, default: null, maxlength: 500 })
  lastError: string | null;

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  @Prop({ type: Date, default: null })
  expireAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const AccountDeletionSchema =
  SchemaFactory.createForClass(AccountDeletion);

AccountDeletionSchema.index({ completedAt: 1, updatedAt: 1 });
AccountDeletionSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
