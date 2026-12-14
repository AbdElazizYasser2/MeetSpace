import { Injectable } from '@nestjs/common';
import { ReportQueryDto } from '../dtos/report-query.dto';
import { HOST_SPAN_DAYS, IDS_CAP } from '../helpers/reports.constants';
import {
  fillBuckets,
  resolvePeriod,
  round1,
  toHourArray,
  toSeconds,
  toWeekdayArray,
} from '../helpers/reports.utils';
import { ReportsRepository } from '../reports.repository';

@Injectable()
export class HostReportService {
  constructor(private readonly repository: ReportsRepository) {}

  async overview(userId: string, query: ReportQueryDto) {
    const timezone =
      query.timezone ?? (await this.repository.findTimezone(userId)) ?? 'UTC';
    const period = resolvePeriod(query, timezone, HOST_SPAN_DAYS);

    const facets = await this.repository.hostOverview(userId, period);
    const meetingIds = facets.ids.map((row) => row._id);

    const [extras, names] = await Promise.all([
      this.repository.hostExtras(userId, period, meetingIds),
      this.repository.userNames(facets.top.map((row) => row._id)),
    ]);

    const s = facets.summary[0] ?? {
      meetings: 0,
      durationMs: 0,
      attendances: 0,
      attended: 0,
      attendedSeconds: 0,
    };
    const durationSeconds = toSeconds(s.durationMs);

    return {
      period: {
        from: period.from,
        to: period.to,
        groupBy: period.groupBy,
        timezone: period.timezone,
      },
      summary: {
        meetings: s.meetings,
        totalDurationSeconds: durationSeconds,
        averageDurationSeconds: s.meetings
          ? Math.round(durationSeconds / s.meetings)
          : 0,
        participants: s.attendances,
        participantsAttended: s.attended,
        uniqueParticipants: facets.unique[0]?.n ?? 0,
        averageParticipantsPerMeeting: s.meetings
          ? round1(s.attendances / s.meetings)
          : 0,
        averageAttendanceSeconds: s.attended
          ? Math.round(s.attendedSeconds / s.attended)
          : 0,
        cancelled: extras.cancelled,
        missed: extras.missed,
      },
      engagement: {
        publicMessages: extras.publicMessages,
        reactions: extras.reactions.total,
        handRaises: extras.reactions.handRaises,
      },
      recordings: {
        completed: extras.recordings.count,
        totalDurationSeconds: extras.recordings.seconds,
        totalSizeBytes: extras.recordings.bytes,
      },
      series: fillBuckets(period, facets.series, (bucket, row) => ({
        period: bucket.key,
        start: bucket.start,
        meetings: row?.meetings ?? 0,
        durationSeconds: toSeconds(row?.durationMs ?? 0),
        participants: row?.attendances ?? 0,
      })),
      distribution: {
        byWeekday: toWeekdayArray(facets.weekday),
        byHour: toHourArray(facets.hours),
      },
      topParticipants: facets.top.map((row) => ({
        userId: row._id,
        displayName: names.get(row._id) ?? 'Unknown',
        meetings: row.meetings,
        totalSeconds: row.seconds,
      })),
      truncated: meetingIds.length >= IDS_CAP,
    };
  }
}
