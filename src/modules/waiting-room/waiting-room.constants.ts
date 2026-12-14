export const waitRoom = (meetingId: string) => `w:${meetingId}`;
export const waitUserRoom = (meetingId: string, userId: string) =>
  `wu:${meetingId}:${userId}`;

export const HEARTBEAT_MS = 15_000;
export const WAITING_JOIN_LIMIT = { limit: 10, windowMs: 60_000 };
export const WAITING_ACTION_LIMIT = { limit: 30, windowMs: 10_000 };
export const WAITING_LIST_LIMIT = 100;
