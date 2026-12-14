export const SCHEDULING_QUEUE = 'meeting-scheduling';
export const TICK_SCHEDULER_ID = 'meeting-scheduling-tick';
export const HOUSEKEEPING_SCHEDULER_ID = 'meeting-scheduling-housekeeping';

export enum SchedulingJob {
  TICK = 'tick',
  HOUSEKEEPING = 'housekeeping',
  SERIES_GENERATE = 'series-generate',
}

export const MINUTE_MS = 60_000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export const TICK_EVERY_MS = MINUTE_MS;
export const HOUSEKEEPING_EVERY_MS = 10 * MINUTE_MS;

export const REMINDER_LEAD_MS = 15 * MINUTE_MS;
export const CHANGE_DEBOUNCE_MS = MINUTE_MS;
export const CANCEL_LOOKBACK_MS = 7 * DAY_MS;

export const MISSED_GRACE_MS = DAY_MS;
export const UNSCHEDULED_TTL_MS = 7 * DAY_MS;

export const CLOSED_WINDOW_MS = 7 * DAY_MS;
export const INVITATION_RETENTION_MS = 90 * DAY_MS;

export const BATCH_SIZE = 200;

export const SERIES_GENERATE_SCHEDULER_ID = 'meeting-series-generate';
export const SERIES_GENERATE_EVERY_MS = 15 * MINUTE_MS;
