import {
  PARTICIPANT_ROLE,
  ParticipantRole,
} from '../../common/constants/participants.constant';

export const REALTIME_NAMESPACE = 'meetings';

export const meetingRoom = (meetingId: string) => `m:${meetingId}`;
export const userRoom = (meetingId: string, userId: string) =>
  `mu:${meetingId}:${userId}`;

export const modRoom = (meetingId: string) => `mod:${meetingId}`;

export const isModerator = (role: ParticipantRole | undefined): boolean =>
  role === PARTICIPANT_ROLE.HOST || role === PARTICIPANT_ROLE.CO_HOST;

export const AUTH_RECHECK_MS = 30_000;
export const MEMBER_RECHECK_MS = 5_000;
export const MAX_SOCKETS_PER_USER = 5;
export const MAX_TOKEN_LENGTH = 4_096;
export const JOIN_LIMIT = { limit: 10, windowMs: 60_000 };
