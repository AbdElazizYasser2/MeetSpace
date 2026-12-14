import { DateTime, IANAZone } from 'luxon';
import type { RecurrenceFrequency } from '../../../../common/constants/series.constant';
import { RECURRENCE_FREQUENCY } from '../../../../common/constants/series.constant';

const DAY_MS = 86_400_000;
const MAX_ITERATIONS = 2_000;
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  daysOfWeek: number[];
  until: string | null;
}

export function dayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number);

  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function dateOf(dn: number): string {
  return new Date(dn * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return dateOf(dayNumber(date) + days);
}

export function weekdayOf(date: string): number {
  const js = new Date(dayNumber(date) * DAY_MS).getUTCDay();

  return js === 0 ? 7 : js;
}

export function isValidDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && dateOf(dayNumber(date)) === date;
}

export function isValidZone(zone: string): boolean {
  return IANAZone.isValidZone(zone);
}

export function localToday(zone: string): string {
  return DateTime.now().setZone(zone).toISODate() ?? '';
}

export function toInstant(
  date: string,
  time: string,
  zone: string,
): Date | null {
  const value = DateTime.fromISO(`${date}T${time}`, { zone });

  return value.isValid ? value.toUTC().toJSDate() : null;
}

export function occurrenceDates(
  rule: RecurrenceRule,
  startDate: string,
  from: string,
  to: string,
  limit = Number.POSITIVE_INFINITY,
): string[] {
  const startDn = dayNumber(startDate);
  const fromDn = Math.max(dayNumber(from), startDn);
  const toDn = Math.min(
    dayNumber(to),
    rule.until ? dayNumber(rule.until) : Number.POSITIVE_INFINITY,
  );

  if (fromDn > toDn || limit <= 0) {
    return [];
  }

  const result: string[] = [];

  const accept = (dn: number): boolean => {
    if (dn < fromDn) {
      return true;
    }

    if (dn > toDn) {
      return false;
    }

    result.push(dateOf(dn));

    return result.length < limit;
  };

  switch (rule.frequency) {
    case RECURRENCE_FREQUENCY.DAILY: {
      let step = Math.max(0, Math.ceil((fromDn - startDn) / rule.interval));

      for (let i = 0; i < MAX_ITERATIONS; i++, step++) {
        if (!accept(startDn + step * rule.interval)) {
          break;
        }
      }

      break;
    }

    case RECURRENCE_FREQUENCY.WEEKLY: {
      const days = [...new Set(rule.daysOfWeek)].sort((a, b) => a - b);
      const weekStart = startDn - (weekdayOf(startDate) - 1);
      const span = 7 * rule.interval;
      let block = Math.max(0, Math.floor((fromDn - weekStart) / span));
      let stop = false;

      for (let i = 0; i < MAX_ITERATIONS && !stop; i++, block++) {
        const blockStart = weekStart + block * span;

        for (const dow of days) {
          const dn = blockStart + dow - 1;

          if (dn < startDn) {
            continue;
          }

          if (!accept(dn)) {
            stop = true;
            break;
          }
        }
      }

      break;
    }

    case RECURRENCE_FREQUENCY.MONTHLY: {
      const [startYear, startMonth, startDay] = startDate
        .split('-')
        .map(Number);
      const startIndex = startYear * 12 + (startMonth - 1);
      const [fromYear, fromMonth] = dateOf(fromDn).split('-').map(Number);
      const fromIndex = fromYear * 12 + (fromMonth - 1);
      let step = Math.max(
        0,
        Math.floor((fromIndex - startIndex) / rule.interval),
      );

      for (let i = 0; i < MAX_ITERATIONS; i++, step++) {
        const index = startIndex + step * rule.interval;
        const year = Math.floor(index / 12);
        const month = (index % 12) + 1;
        const day = Math.min(
          startDay,
          new Date(Date.UTC(year, month, 0)).getUTCDate(),
        );

        if (!accept(Math.floor(Date.UTC(year, month - 1, day) / DAY_MS))) {
          break;
        }
      }

      break;
    }
  }

  return result;
}

export function describeRecurrence(
  rule: RecurrenceRule,
  startDate: string,
  startTime: string,
  timezone: string,
): string {
  const every = (unit: string, plural: string) =>
    rule.interval === 1 ? `Every ${unit}` : `Every ${rule.interval} ${plural}`;

  let pattern: string;

  switch (rule.frequency) {
    case RECURRENCE_FREQUENCY.DAILY:
      pattern = every('day', 'days');
      break;
    case RECURRENCE_FREQUENCY.WEEKLY:
      pattern = `${every('week', 'weeks')} on ${[...new Set(rule.daysOfWeek)]
        .sort((a, b) => a - b)
        .map((day) => WEEKDAY_NAMES[day - 1])
        .join(', ')}`;
      break;
    default:
      pattern = `${every('month', 'months')} on day ${Number(startDate.slice(8, 10))}`;
  }

  return `${pattern} at ${startTime} (${timezone})${
    rule.until ? `, until ${rule.until}` : ''
  }`;
}
