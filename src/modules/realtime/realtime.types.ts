import type { ParticipantRole } from '../../common/constants/participants.constant';

export type RealtimeErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_PAYLOAD'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'NOT_A_MEMBER'
  | 'NOT_IN_MEETING'
  | 'MEETING_NOT_LIVE'
  | 'CHAT_DISABLED'
  | 'RATE_LIMITED'
  | 'TOO_MANY_CONNECTIONS'
  | 'INTERNAL';

export type Ack<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: RealtimeErrorCode; message: string } };

export interface SocketData {
  userId: string;
  token: string;
  issuedAt: number | null;
  authCheckedAt: number;
  meetingId?: string;
  displayName?: string;
  role?: ParticipantRole;
  chatEnabled?: boolean;
  memberCheckedAt?: number;
}

export interface RealtimeContext {
  userId: string;
  meetingId: string;
  displayName: string;
  role: ParticipantRole;
  chatEnabled: boolean;
}
