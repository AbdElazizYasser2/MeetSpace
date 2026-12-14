import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../../infrastructure/redis/redis.service';
import { ReportQueryDto } from '../dtos/report-query.dto';
import {
  ADMIN_CACHE_TTL_SECONDS,
  ADMIN_ROUND_MS,
  ADMIN_SPAN_DAYS,
} from '../helpers/reports.constants';
import {
  fillBuckets,
  resolvePeriod,
  toSeconds,
} from '../helpers/reports.utils';
import { ReportsRepository } from '../reports.repository';

@Injectable()
export class AdminReportService {
  private readonly logger = new Logger(AdminReportService.name);

  constructor(
    private readonly repository: ReportsRepository,
    private readonly redis: RedisService,
  ) {}

  async overview(adminId: string, query: ReportQueryDto) {
    const timezone =
      query.timezone ?? (await this.repository.findTimezone(adminId)) ?? 'UTC';
    const period = resolvePeriod(
      query,
      timezone,
      ADMIN_SPAN_DAYS,
      ADMIN_ROUND_MS,
    );

    const key = `reports:admin:${period.from.toISOString()}:${period.to.toISOString()}:${period.groupBy}:${period.timezone}`;
    const cached = await this.cacheGet(key);

    if (cached) {
      return cached;
    }

    const [meetings, newUsers, counts] = await Promise.all([
      this.repository.adminMeetings(period),
      this.repository.newUsersSeries(period),
      this.repository.adminCounts(period),
    ]);

    const names = await this.repository.userNames(
      meetings.topHosts.map((row) => row._id),
    );
    const s = meetings.summary[0] ?? {
      meetings: 0,
      durationMs: 0,
      attendances: 0,
    };

    const result = {
      generatedAt: new Date().toISOString(),
      period: {
        from: period.from,
        to: period.to,
        groupBy: period.groupBy,
        timezone: period.timezone,
      },
      users: {
        total: counts.totalUsers,
        active: counts.activeUsers,
        suspended: counts.suspendedUsers,
        newInPeriod: newUsers.reduce((sum, row) => sum + row.count, 0),
        newSeries: fillBuckets(period, newUsers, (bucket, row) => ({
          period: bucket.key,
          start: bucket.start,
          count: row?.count ?? 0,
        })),
      },
      meetings: {
        ended: s.meetings,
        totalDurationSeconds: toSeconds(s.durationMs),
        participants: s.attendances,
        uniqueHosts: meetings.hosts[0]?.n ?? 0,
        liveNow: counts.live,
        upcoming: counts.upcoming,
        cancelled: counts.cancelled,
        missed: counts.missed,
        series: fillBuckets(period, meetings.series, (bucket, row) => ({
          period: bucket.key,
          start: bucket.start,
          meetings: row?.meetings ?? 0,
          durationSeconds: toSeconds(row?.durationMs ?? 0),
          participants: row?.attendances ?? 0,
        })),
        topHosts: meetings.topHosts.map((row) => ({
          hostId: row._id,
          displayName: names.get(row._id) ?? 'Unknown',
          meetings: row.meetings,
          durationSeconds: toSeconds(row.durationMs),
          participants: row.attendances,
        })),
      },
      recordings: {
        storedCount: counts.recordingsStored.count,
        storedBytes: counts.recordingsStored.bytes,
        failedInPeriod: counts.recordingsFailed,
        activeNow: counts.recordingsActive,
      },
      attention: {
        pendingAccountDeletions: counts.pendingDeletions,
        stuckAccountDeletions: counts.stuckDeletions,
      },
    };

    await this.cacheSet(key, result);

    return result;
  }

  private async cacheGet(key: string) {
    try {
      return (await this.redis.get<Record<string, unknown>>(key)) ?? null;
    } catch (err) {
      this.logger.warn(`Report cache read failed: ${String(err)}`);
      return null;
    }
  }

  private async cacheSet(key: string, value: unknown): Promise<void> {
    try {
      await this.redis.set(key, value, ADMIN_CACHE_TTL_SECONDS);
    } catch (err) {
      this.logger.warn(`Report cache write failed: ${String(err)}`);
    }
  }
}
