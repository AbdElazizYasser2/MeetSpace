import type { MeetingSeries } from '../schemas/series.schema';
import type { RecurrenceRule } from './recurrence';
import { describeRecurrence } from './recurrence';

export function ruleOf(series: MeetingSeries): RecurrenceRule {
  return {
    frequency: series.recurrence.frequency,
    interval: series.recurrence.interval,
    daysOfWeek: series.recurrence.daysOfWeek ?? [],
    until: series.recurrence.until ?? null,
  };
}

export function summaryOf(series: MeetingSeries): string {
  return describeRecurrence(
    ruleOf(series),
    series.startDate,
    series.startTime,
    series.timezone,
  );
}

export function toSeriesView(series: MeetingSeries) {
  return {
    id: series._id,
    title: series.title,
    description: series.description,
    timezone: series.timezone,
    startDate: series.startDate,
    startTime: series.startTime,
    durationMinutes: series.durationMinutes,
    recurrence: {
      frequency: series.recurrence.frequency,
      interval: series.recurrence.interval,
      daysOfWeek: series.recurrence.daysOfWeek ?? [],
      until: series.recurrence.until ?? null,
      count: series.recurrence.count ?? null,
    },
    summary: summaryOf(series),
    settings: { ...series.settings },
    status: series.status,
    invitees: (series.invitees ?? []).map((invitee) => ({
      email: invitee.email,
      addedAt: invitee.addedAt,
    })),
    generatedThrough: series.generatedThrough,
    createdAt: series.createdAt,
    updatedAt: series.updatedAt,
  };
}
