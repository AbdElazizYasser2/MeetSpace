import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export const STATE_TTL_MS = 24 * 60 * 60 * 1000;
const LOG_EVERY_MS = 30_000;

const RATE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return count`;

type ScriptRedis = Redis & {
  realtimeRateHit(key: string, windowMs: number): Promise<number>;
};

const handsKey = (meetingId: string) => `rt:hands:${meetingId}`;
const countsKey = (meetingId: string) => `rt:counts:${meetingId}`;

@Injectable()
export class RealtimeRedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeRedisService.name);
  private readonly redis: ScriptRedis;
  private lastLoggedAt = 0;

  constructor(config: ConfigService) {
    const redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: Number(config.get('REDIS_PORT', 6379)),
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
    });

    redis.defineCommand('realtimeRateHit', {
      numberOfKeys: 1,
      lua: RATE_SCRIPT,
    });
    redis.on('error', (err) => this.logFailure(err));

    this.redis = redis as ScriptRedis;
  }

  async onModuleDestroy() {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }

  async hit(key: string, limit: number, windowMs: number): Promise<boolean> {
    try {
      return (
        (await this.redis.realtimeRateHit(`rt:rl:${key}`, windowMs)) <= limit
      );
    } catch (err) {
      this.logFailure(err);
      return true;
    }
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async raiseHand(
    meetingId: string,
    userId: string,
    max: number,
  ): Promise<{ position: number; added: boolean } | null> {
    const key = handsKey(meetingId);
    const existing = await this.redis.zrank(key, userId);

    if (existing !== null) {
      return { position: existing + 1, added: false };
    }

    if ((await this.redis.zcard(key)) >= max) {
      return null;
    }

    await this.redis.zadd(key, 'NX', Date.now(), userId);
    await this.redis.pexpire(key, STATE_TTL_MS);

    const rank = await this.redis.zrank(key, userId);

    return rank === null ? null : { position: rank + 1, added: true };
  }

  async lowerHand(meetingId: string, userId: string): Promise<boolean> {
    return (await this.redis.zrem(handsKey(meetingId), userId)) > 0;
  }

  listHands(meetingId: string): Promise<string[]> {
    return this.redis.zrange(handsKey(meetingId), 0, -1);
  }

  async clearHands(meetingId: string): Promise<void> {
    await this.redis.del(handsKey(meetingId));
  }

  async incrementCount(meetingId: string, field: string): Promise<void> {
    await this.redis
      .multi()
      .hincrby(countsKey(meetingId), field, 1)
      .pexpire(countsKey(meetingId), STATE_TTL_MS)
      .exec();
  }

  async takeCounts(meetingId: string): Promise<Record<string, number>> {
    const result = await this.redis
      .multi()
      .hgetall(countsKey(meetingId))
      .del(countsKey(meetingId))
      .exec();

    const raw = (result?.[0]?.[1] ?? {}) as Record<string, string>;

    return Object.fromEntries(
      Object.entries(raw).map(([field, value]) => [field, Number(value)]),
    );
  }

  private logFailure(err: unknown) {
    const now = Date.now();

    if (now - this.lastLoggedAt < LOG_EVERY_MS) {
      return;
    }

    this.lastLoggedAt = now;
    this.logger.error(
      `Realtime Redis error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
