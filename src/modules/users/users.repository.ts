import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import type { Model } from 'mongoose';

import type {
  UserRole,
  UserStatus,
} from '../../common/constants/users.constant';

import { USER_ROLE } from '../../common/constants/users.constant';
import { escapeRegex } from '../../common/utils/regex.util';

import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';

import { PROFILE_FIELDS } from './helpers/users.constants';

import type {
  ProfileChanges,
  UserRecord,
  UserWithPassword,
} from './helpers/users.types';

import type { UserDocument } from './schemas/users.schema';
import { User } from './schemas/users.schema';

interface AdminListParams {
  status?: UserStatus;
  role?: UserRole;
  search?: string;
}

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  findProfile(id: string) {
    return this.userModel
      .findOne({ _id: id, deletedAt: null })
      .select(PROFILE_FIELDS)
      .lean<UserRecord>()
      .exec();
  }

  findForPassword(id: string) {
    return this.userModel
      .findOne({ _id: id, deletedAt: null })
      .select('+passwordHash')
      .lean<UserWithPassword>()
      .exec();
  }

  findMany(params: AdminListParams, skip: number, take: number) {
    return this.userModel
      .find(this.adminFilter(params))
      .select(PROFILE_FIELDS)
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(take)
      .lean<UserRecord[]>()
      .exec();
  }

  countMany(params: AdminListParams) {
    return this.userModel.countDocuments(this.adminFilter(params)).exec();
  }

  updateProfile(id: string, data: ProfileChanges) {
    return this.userModel
      .findOneAndUpdate(
        { _id: id, deletedAt: null },
        { $set: data },
        { new: true, runValidators: true },
      )
      .select(PROFILE_FIELDS)
      .lean<UserRecord>()
      .exec();
  }

  async replacePassword(
    id: string,
    currentHash: string,
    newHash: string,
  ): Promise<boolean> {
    const result = await this.userModel.updateOne(
      { _id: id, deletedAt: null, passwordHash: currentHash },
      {
        $set: {
          passwordHash: newHash,
          passwordChangedAt: new Date(),
          passwordResetTokenHash: null,
          passwordResetTokenExpiry: null,
        },
      },
    );

    return result.modifiedCount === 1;
  }

  async saveVerificationToken(
    id: string,
    tokenHash: string,
    expiry: Date,
  ): Promise<boolean> {
    const result = await this.userModel.updateOne(
      { _id: id, deletedAt: null, emailVerifiedAt: null },
      {
        $set: {
          emailVerificationTokenHash: tokenHash,
          emailVerificationTokenExpiry: expiry,
        },
      },
    );

    return result.matchedCount === 1;
  }

  async consumeVerificationToken(tokenHash: string): Promise<boolean> {
    const result = await this.userModel.updateOne(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerificationTokenExpiry: { $gt: new Date() },
        deletedAt: null,
      },
      {
        $set: {
          emailVerifiedAt: new Date(),
          emailVerificationTokenHash: null,
          emailVerificationTokenExpiry: null,
        },
      },
    );

    return result.modifiedCount === 1;
  }

  setStatus(id: string, status: UserStatus) {
    return this.userModel
      .findOneAndUpdate(
        { _id: id, deletedAt: null, role: { $ne: USER_ROLE.ADMIN } },
        { $set: { status } },
        { returnDocument: 'after', runValidators: true },
      )
      .select(PROFILE_FIELDS)
      .lean<UserRecord>()
      .exec();
  }

  async anonymize(id: string): Promise<boolean> {
    const result = await this.userModel.updateOne(
      { _id: id, deletedAt: null },
      {
        $set: {
          firstName: 'Deleted',
          lastName: 'User',
          email: `deleted-${id}@deleted.invalid`,
          passwordHash: randomBytes(32).toString('hex'),
          avatar: null,
          emailVerifiedAt: null,
          emailVerificationTokenHash: null,
          emailVerificationTokenExpiry: null,
          passwordResetTokenHash: null,
          passwordResetTokenExpiry: null,
          lastLoginAt: null,
          passwordChangedAt: null,
          timezone: 'UTC',
          deletedAt: new Date(),
        },
      },
    );

    return result.modifiedCount === 1;
  }

  private adminFilter({ status, role, search }: AdminListParams) {
    const term = search?.trim();
    const pattern = term ? escapeRegex(term) : null;

    return {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(role ? { role } : {}),
      ...(pattern
        ? {
            $or: [
              { email: { $regex: pattern, $options: 'i' } },
              { firstName: { $regex: pattern, $options: 'i' } },
              { lastName: { $regex: pattern, $options: 'i' } },
            ],
          }
        : {}),
    };
  }
}
