export const RECORDINGS_QUEUE = 'recordings-maintenance';
export const RECONCILE_SCHEDULER_ID = 'recordings-reconcile';
export const CLEANUP_SCHEDULER_ID = 'recordings-cleanup';

export enum RecordingsJob {
  RECONCILE = 'reconcile',
  CLEANUP = 'cleanup',
}

export const RECONCILE_EVERY_MS = 5 * 60_000;
export const CLEANUP_EVERY_MS = 60 * 60_000;

export const STALE_AFTER_MS = 3 * 60_000;
export const START_TIMEOUT_MS = 2 * 60_000;
export const BATCH_SIZE = 50;

export const MAX_STORED_PER_HOST = 100;
export const DEFAULT_RETENTION_DAYS = 30;

export const fileKeyFor = (meetingId: string, recordingId: string) =>
  `recordings/${meetingId}/${recordingId}.mp4`;
