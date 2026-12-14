import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ActivityLogsRepository } from './activity-logs.repository';
import {
  DEFAULT_RETENTION_DAYS,
  MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
} from './helpers/activity.constants';
import type { ActivityEntry } from './helpers/activity.types';
import { sanitizeMetadata } from './helpers/activity.utils';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ActivityRecorderService {
  private readonly logger = new Logger(ActivityRecorderService.name);
  private readonly retentionMs: number;

  constructor(
    private readonly repository: ActivityLogsRepository,
    config: ConfigService,
  ) {
    const days =
      Number(config.get('ACTIVITY_LOG_RETENTION_DAYS')) ||
      DEFAULT_RETENTION_DAYS;

    this.retentionMs =
      Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, days)) * DAY_MS;
  }

  async record(entry: ActivityEntry): Promise<void> {
    try {
      await this.repository.insert({
        action: entry.action,
        actorId: entry.actorId ?? null,
        targetUserId: entry.targetUserId ?? null,
        meetingId: entry.meetingId ?? null,
        entityId: entry.entityId ?? null,
        metadata: sanitizeMetadata(entry.metadata),
        expireAt: new Date(Date.now() + this.retentionMs),
      });
    } catch (err) {
      this.logger.error(`Failed to record activity ${entry.action}`, err);
    }
  }
}
