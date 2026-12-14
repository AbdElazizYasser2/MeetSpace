export const ACCOUNT_CLEANUP_QUEUE = 'account-cleanup';
export const SWEEP_SCHEDULER_ID = 'account-cleanup-sweep';

export enum AccountCleanupJob {
  PURGE = 'purge',
  SWEEP = 'sweep',
}

export enum CleanupStep {
  LIVE_MEETINGS = 'LIVE_MEETINGS',
  PARTICIPANTS = 'PARTICIPANTS',
  CHAT = 'CHAT',
  RECORDINGS = 'RECORDINGS',
  DESCRIPTIONS = 'DESCRIPTIONS',
}

export const MINUTE_MS = 60_000;
export const SWEEP_EVERY_MS = 10 * MINUTE_MS;
export const STALE_AFTER_MS = 10 * MINUTE_MS;
export const ABORT_AFTER_MS = 60 * MINUTE_MS;
export const MAX_ATTEMPTS = 30;
export const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * MINUTE_MS;

export const SWEEP_BATCH = 50;
export const MAX_ROUNDS = 20;
export const PAGE_SIZE = 100;
