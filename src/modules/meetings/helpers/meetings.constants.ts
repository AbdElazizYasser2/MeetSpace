export const MEETING_LIFECYCLE_QUEUE = 'meeting-lifecycle';
export const SWEEP_SCHEDULER_ID = 'meeting-lifecycle-sweep';
export const SWEEP_EVERY_MS = 5 * 60_000;

export enum MeetingLifecycleJob {
  SWEEP = 'sweep',
}

export const HOUR_MS = 60 * 60 * 1000;

export const MAX_LIVE_DURATION_MS = 12 * HOUR_MS;
export const STALE_BATCH_SIZE = 50;

export const DEFAULT_DURATION_MS = HOUR_MS;
export const MAX_DURATION_MS = 24 * HOUR_MS;
export const START_TOLERANCE_MS = 60_000;
export const MAX_ADVANCE_MS = 365 * 24 * HOUR_MS;

export const MAX_ACTIVE_MEETINGS_PER_HOST = 50;
export const DEFAULT_MAX_PARTICIPANTS = 50;
export const MAX_PARTICIPANTS_LIMIT = 100;

export const ROOM_EMPTY_TIMEOUT_SECONDS = 300;

export const CODE_ATTEMPTS = 5;
export const MEETING_CODE_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
