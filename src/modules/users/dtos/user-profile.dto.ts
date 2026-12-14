import { UserRole, UserStatus } from '../../../common/constants/users.constant';

export class UserProfileDto {
  id: string;

  firstName: string;

  lastName: string;

  fullName: string;

  email: string;

  avatar?: string | null;

  avatarInitials?: string | null;

  timezone: string;

  role: UserRole;

  status: UserStatus;

  emailVerified: boolean;

  emailVerifiedAt?: Date | null;

  lastLoginAt?: Date | null;

  createdAt: Date;
}

export class AdminUserDto extends UserProfileDto {
  updatedAt: Date;
}
