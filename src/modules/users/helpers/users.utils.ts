import type { UserRecord } from './users.types';

function initial(value: string): string {
  return Array.from(value.trim())[0] ?? '';
}

export function toUserView(user: UserRecord) {
  const { _id, ...rest } = user;

  return {
    ...rest,
    id: _id,
    fullName: `${user.firstName} ${user.lastName}`,
    avatarInitials: user.avatar
      ? null
      : `${initial(user.firstName)}${initial(user.lastName)}`.toUpperCase(),
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}
