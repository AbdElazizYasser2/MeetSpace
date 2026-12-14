import type { AuthUserRecord } from './auth.types';

export function toAuthUser(user: AuthUserRecord) {
  return {
    id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `${user.firstName} ${user.lastName}`,
    email: user.email,
    avatar: user.avatar,
    role: user.role,
    status: user.status,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}
