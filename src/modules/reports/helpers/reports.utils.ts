import { BadRequestException } from '@nestjs/common';
import { DateTime, IANAZone } from 'luxon';
import { ReportMessages } from '../../../common/constants/messages.constant';
import type { ReportGroupBy } from '../../../common/constants/reports.constant';
import { REPORT_GROUP_BY } from '../../../common/constants/reports.constant';
import { DAY_MS, DEFAULT_RANGE_DAYS, MAX_BUCKETS } from './reports.constants';
import type { Period } from './reports.types';

interface PeriodQuery {
  from?: Date;
  to?: Date;
  groupBy?: ReportGroupBy;
}

export function resolvePeriod(
  query: PeriodQuery,
  timezone: string,
  limits: Record<ReportGroupBy, number>,
  roundMs = 0,
): Period {
  if (!IANAZone.isValidZone(timezone)) {
    throw new BadRequestException(ReportMessages.INVALID_TIMEZONE);
  }

  const groupBy = query.groupBy ?? REPORT_GROUP_BY.DAY;
  const now = roundMs ? Math.floor(Date.now() / roundMs) * roundMs : Date.now();
  const to = query.to ?? new Date(now);
  const from =
    query.from ?? new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);

  if (from >= to) {
    throw new BadRequestException(ReportMessages.INVALID_RANGE);
  }

  if ((to.getTime() - from.getTime()) / DAY_MS > limits[groupBy]) {
    throw new BadRequestException(ReportMessages.RANGE_TOO_LARGE);
  }

  return { from, to, groupBy, timezone };
}

export function bucketFormat(groupBy: ReportGroupBy): string {
  switch (groupBy) {
    case REPORT_GROUP_BY.WEEK:
      return '%G-W%V';
    case REPORT_GROUP_BY.MONTH:
      return '%Y-%m';
    default:
      return '%Y-%m-%d';
  }
}

function keyOf(date: DateTime, groupBy: ReportGroupBy): string {
  switch (groupBy) {
    case REPORT_GROUP_BY.WEEK:
      return date.toFormat("kkkk-'W'WW");
    case REPORT_GROUP_BY.MONTH:
      return date.toFormat('yyyy-MM');
    default:
      return date.toFormat('yyyy-MM-dd');
  }
}

const UNIT = { DAY: 'day', WEEK: 'week', MONTH: 'month' } as const;
const STEP = {
  DAY: { days: 1 },
  WEEK: { weeks: 1 },
  MONTH: { months: 1 },
} as const;

export function bucketsOf(period: Period): { key: string; start: string }[] {
  const end = DateTime.fromJSDate(period.to, { zone: period.timezone });
  let cursor = DateTime.fromJSDate(period.from, {
    zone: period.timezone,
  }).startOf(UNIT[period.groupBy]);
  const buckets: { key: string; start: string }[] = [];

  while (cursor < end && buckets.length < MAX_BUCKETS) {
    buckets.push({
      key: keyOf(cursor, period.groupBy),
      start: cursor.toISODate() ?? '',
    });
    cursor = cursor.plus(STEP[period.groupBy]);
  }

  return buckets;
}

export function fillBuckets<T extends { _id: string }, R>(
  period: Period,
  rows: T[],
  map: (bucket: { key: string; start: string }, row: T | undefined) => R,
): R[] {
  const byKey = new Map(rows.map((row) => [row._id, row]));

  return bucketsOf(period).map((bucket) => map(bucket, byKey.get(bucket.key)));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export const toSeconds = (ms: number) => Math.round(ms / 1000);

export function toWeekdayArray(rows: { _id: number; n: number }[]): number[] {
  const result = Array<number>(7).fill(0);

  for (const row of rows) {
    if (row._id >= 1 && row._id <= 7) {
      result[row._id - 1] = row.n;
    }
  }

  return result;
}

export function toHourArray(rows: { _id: number; n: number }[]): number[] {
  const result = Array<number>(24).fill(0);

  for (const row of rows) {
    if (row._id >= 0 && row._id <= 23) {
      result[row._id] = row.n;
    }
  }

  return result;
}
