import type {
  UserRole,
  UserStatus,
} from '../../../common/constants/users.constant';

export interface AuthUserRecord {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatar: string | null;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
}

export type LoginRecord = AuthUserRecord & { passwordHash: string };

export interface NewUser {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  timezone?: string;
}

export interface ResetRecipient {
  _id: string;
  firstName: string;
  email: string;
}
