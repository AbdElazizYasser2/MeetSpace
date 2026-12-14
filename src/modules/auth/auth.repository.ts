import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { USER_STATUS } from '../../common/constants/users.constant';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../users/schemas/users.schema';
import { User } from '../users/schemas/users.schema';
import {
  AUTH_USER_FIELDS,
  RESET_COOLDOWN_MS,
  RESET_TOKEN_TTL_MS,
} from './helpers/auth.constants';
import type {
  AuthUserRecord,
  LoginRecord,
  NewUser,
  ResetRecipient,
} from './helpers/auth.types';

@Injectable()
export class AuthRepository {
  constructor(
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async existsByEmail(email: string): Promise<boolean> {
    const user = await this.userModel
      .findOne({ email, deletedAt: null })
      .select('_id')
      .lean<{ _id: string }>()
      .exec();

    return user !== null;
  }

  async create(data: NewUser): Promise<AuthUserRecord> {
    const doc = await this.userModel.create(data);

    return {
      _id: doc._id,
      firstName: doc.firstName,
      lastName: doc.lastName,
      email: doc.email,
      avatar: doc.avatar,
      role: doc.role,
      status: doc.status,
      emailVerifiedAt: doc.emailVerifiedAt,
    };
  }

  findForLogin(email: string) {
    return this.userModel
      .findOne({ email, deletedAt: null })
      .select(`${AUTH_USER_FIELDS} +passwordHash`)
      .lean<LoginRecord>()
      .exec();
  }

  async touchLastLogin(id: string): Promise<void> {
    await this.userModel.updateOne({ _id: id }, { lastLoginAt: new Date() });
  }

  saveResetToken(
    email: string,
    tokenHash: string,
  ): Promise<ResetRecipient | null> {
    const now = Date.now();
    const issuedAfter = new Date(now + RESET_TOKEN_TTL_MS - RESET_COOLDOWN_MS);

    return this.userModel
      .findOneAndUpdate(
        {
          email,
          deletedAt: null,
          status: USER_STATUS.ACTIVE,
          $or: [
            { passwordResetTokenExpiry: null },
            { passwordResetTokenExpiry: { $lt: issuedAfter } },
          ],
        },
        {
          $set: {
            passwordResetTokenHash: tokenHash,
            passwordResetTokenExpiry: new Date(now + RESET_TOKEN_TTL_MS),
          },
        },
        { new: true },
      )
      .select('firstName email')
      .lean<ResetRecipient>()
      .exec();
  }

  async hasValidResetToken(tokenHash: string): Promise<boolean> {
    const user = await this.userModel
      .findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetTokenExpiry: { $gt: new Date() },
        deletedAt: null,
        status: USER_STATUS.ACTIVE,
      })
      .select('_id')
      .lean<{ _id: string }>()
      .exec();

    return user !== null;
  }

  consumeResetToken(
    tokenHash: string,
    passwordHash: string,
  ): Promise<ResetRecipient | null> {
    return this.userModel
      .findOneAndUpdate(
        {
          passwordResetTokenHash: tokenHash,
          passwordResetTokenExpiry: { $gt: new Date() },
          deletedAt: null,
          status: USER_STATUS.ACTIVE,
        },
        {
          $set: {
            passwordHash,
            passwordChangedAt: new Date(),
            passwordResetTokenHash: null,
            passwordResetTokenExpiry: null,
          },
        },
        { new: true },
      )
      .select('firstName email')
      .lean<ResetRecipient>()
      .exec();
  }
}
