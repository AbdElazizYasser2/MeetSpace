import type { ReportGroupBy } from '../../../common/constants/reports.constant';

export const DAY_MS = 86_400_000;
export const DEFAULT_RANGE_DAYS = 30;

export const IDS_CAP = 5_000;
export const TOP_LIMIT = 10;
export const MAX_BUCKETS = 400;

export const HOST_SPAN_DAYS: Record<ReportGroupBy, number> = {
  DAY: 366,
  WEEK: 3 * 366,
  MONTH: 5 * 366,
};

export const ADMIN_SPAN_DAYS: Record<ReportGroupBy, number> = {
  DAY: 92,
  WEEK: 366,
  MONTH: 3 * 366,
};

export const ADMIN_CACHE_TTL_SECONDS = 300;
export const ADMIN_ROUND_MS = 5 * 60_000;

export const STUCK_CLEANUP_ATTEMPTS = 30;
