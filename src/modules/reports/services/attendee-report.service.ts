import { Injectable } from '@nestjs/common';
import { ReportQueryDto } from '../dtos/report-query.dto';
import { HOST_SPAN_DAYS } from '../helpers/reports.constants';
import { fillBuckets, resolvePeriod } from '../helpers/reports.utils';
import { ReportsRepository } from '../reports.repository';

@Injectable()
export class AttendeeReportService {
  constructor(private readonly repository: ReportsRepository) {}

  async overview(userId: string, query: ReportQueryDto) {
    const timezone =
      query.timezone ?? (await this.repository.findTimezone(userId)) ?? 'UTC';
    const period = resolvePeriod(query, timezone, HOST_SPAN_DAYS);

    const facets = await this.repository.attendeeOverview(userId, period);
    const s = facets.summary[0] ?? { meetings: 0, attended: 0, seconds: 0 };

    return {
      period: {
        from: period.from,
        to: period.to,
        groupBy: period.groupBy,
        timezone: period.timezone,
      },
      summary: {
        meetings: s.meetings,
        attended: s.attended,
        totalSeconds: s.seconds,
        averageSeconds: s.attended ? Math.round(s.seconds / s.attended) : 0,
        hosts: facets.hosts[0]?.n ?? 0,
      },
      series: fillBuckets(period, facets.series, (bucket, row) => ({
        period: bucket.key,
        start: bucket.start,
        meetings: row?.meetings ?? 0,
        seconds: row?.seconds ?? 0,
      })),
    };
  }
}
