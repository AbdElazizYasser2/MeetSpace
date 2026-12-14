import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { randomUUID } from 'node:crypto';

import type {
  UserRole,
  UserStatus,
} from '../../../common/constants/users.constant';

import {
  USER_ROLE,
  USER_STATUS,
} from '../../../common/constants/users.constant';

export type UserDocument = HydratedDocument<User>;

@Schema({
  timestamps: true,
  versionKey: false,
  collection: 'users',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class User {
  @Prop({ type: String, default: () => randomUUID() })
  _id: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  firstName: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  lastName: string;

  @Prop({
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
    unique: true,
  })
  email: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({
    type: String,
    enum: Object.values(USER_ROLE),
    default: USER_ROLE.USER,
  })
  role: UserRole;

  @Prop({
    type: String,
    enum: Object.values(USER_STATUS),
    default: USER_STATUS.ACTIVE,
  })
  status: UserStatus;

  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  @Prop({ type: String, default: null })
  avatar: string | null;

  @Prop({ type: String, default: null, select: false })
  emailVerificationTokenHash: string | null;

  @Prop({ type: Date, default: null, select: false })
  emailVerificationTokenExpiry: Date | null;

  @Prop({ type: String, default: null, select: false })
  passwordResetTokenHash: string | null;

  @Prop({ type: Date, default: null, select: false })
  passwordResetTokenExpiry: Date | null;

  @Prop({ type: Date, default: null })
  lastLoginAt: Date | null;

  @Prop({ type: Date, default: null })
  passwordChangedAt: Date | null;

  @Prop({ type: String, default: 'UTC' })
  timezone: string;

  @Prop({ type: Date, default: null, select: false })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.virtual('fullName').get(function (this: UserDocument) {
  return `${this.firstName} ${this.lastName}`;
});

UserSchema.virtual('avatarInitials').get(function (this: UserDocument) {
  if (this.avatar) return null;

  return `${this.firstName.charAt(0)}${this.lastName.charAt(0)}`.toUpperCase();
});

UserSchema.index({ role: 1, status: 1 });
UserSchema.index({ createdAt: -1 });
UserSchema.index({ lastLoginAt: -1 });
