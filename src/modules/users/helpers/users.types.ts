import type { User } from '../schemas/users.schema';

import type {
  UserRole,
  UserStatus,
} from '../../../common/constants/users.constant';

export interface AdminUsersFilter {
  status?: UserStatus;
  role?: UserRole;
  search?: string;
}

export type UserRecord = Pick<
  User,
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'avatar'
  | 'timezone'
  | 'role'
  | 'status'
  | 'emailVerifiedAt'
  | 'lastLoginAt'
  | 'createdAt'
  | 'updatedAt'
> & { _id: string };

export type UserWithPassword = UserRecord & { passwordHash: string };

export type ProfileChanges = Partial<
  Pick<User, 'firstName' | 'lastName' | 'timezone' | 'avatar'>
>;
