export const LIVEKIT_RECONCILE_QUEUE = 'livekit-reconcile';
export const RECONCILE_SCHEDULER_ID = 'livekit-reconcile-sweep';
export const RECONCILE_EVERY_MS = 10 * 60_000;

export const RECONCILE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const RECONCILE_BATCH = 500;

export enum LivekitReconcileJob {
  RECONCILE = 'reconcile',
}
