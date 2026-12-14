import { UserRole, UserStatus } from '../../../common/constants/users.constant';

export class AuthUserDto {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  avatar: string | null;
  avatarInitials: string | null;
  timezone: string;
  createdAt: Date;
}
