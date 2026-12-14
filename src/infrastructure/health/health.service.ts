import type { BeforeApplicationShutdown } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import type { Queue } from 'bullmq';
import type { Connection } from 'mongoose';
import { LivekitService } from '../../infrastructure/livekit/livekit.service';
import { RealtimeRedisService } from '../../infrastructure/realtime/realtime-redis.service';
import { HEALTH_QUEUES } from './health.constants';

const CHECK_TIMEOUT_MS = 2_000;

type OptionalState = 'up' | 'down' | 'not_configured';

function withTimeout<T>(
  promise: Promise<T>,
  ms = CHECK_TIMEOUT_MS,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class HealthService implements BeforeApplicationShutdown {
  private shuttingDown = false;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly redis: RealtimeRedisService,
    private readonly livekit: LivekitService,
    private readonly config: ConfigService,
    @Inject(HEALTH_QUEUES) private readonly queues: Queue[],
  ) {}

  beforeApplicationShutdown() {
    this.markShuttingDown();
  }

  markShuttingDown() {
    this.shuttingDown = true;
  }

  liveness() {
    return { status: 'ok' as const };
  }

  async readiness() {
    const [mongo, redis] = await Promise.all([
      this.checkMongo(),
      this.checkRedis(),
    ]);

    const ready = !this.shuttingDown && mongo.up && redis;

    return {
      ready,
      body: {
        status: ready ? ('ok' as const) : ('unavailable' as const),
        checks: {
          mongo: mongo.up ? 'up' : 'down',
          redis: redis ? 'up' : 'down',
        },
        shuttingDown: this.shuttingDown,
      },
    };
  }

  async details() {
    const [mongo, redis, livekit, egress, queues] = await Promise.all([
      this.checkMongo(),
      this.checkRedis(),
      this.checkLivekit(),
      this.checkEgress(),
      this.checkQueues(),
    ]);

    const critical = mongo.up && redis;
    const optionalDown = livekit === 'down' || egress === 'down';

    return {
      status: !critical ? 'unavailable' : optionalDown ? 'degraded' : 'ok',
      version: this.config.get<string>('APP_VERSION', 'dev'),
      environment: this.config.get<string>('NODE_ENV', 'development'),
      uptimeSeconds: Math.round(process.uptime()),
      checks: {
        mongo: {
          state: mongo.up ? 'up' : 'down',
          replicaSet: mongo.replicaSet,
        },
        redis: redis ? 'up' : 'down',
        livekit,
        egress,
        recordingStorage: this.storageConfigured()
          ? 'configured'
          : 'not_configured',
      },
      queues,
    };
  }

  private async checkMongo(): Promise<{
    up: boolean;
    replicaSet: string | null;
  }> {
    try {
      const db = this.connection.db;

      if (this.connection.readyState !== 1 || !db) {
        return { up: false, replicaSet: null };
      }

      const hello = await withTimeout(db.admin().command({ hello: 1 }));

      return {
        up: hello.isWritablePrimary === true,
        replicaSet: typeof hello.setName === 'string' ? hello.setName : null,
      };
    } catch {
      return { up: false, replicaSet: null };
    }
  }

  private async checkRedis(): Promise<boolean> {
    try {
      return await withTimeout(this.redis.ping());
    } catch {
      return false;
    }
  }

  private async checkLivekit(): Promise<OptionalState> {
    if (!this.livekit.isConfigured()) {
      return 'not_configured';
    }

    try {
      return (await withTimeout(this.livekit.isReachable())) ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  // أي رد HTTP (أقل من 500) = الخدمة بتسمع
  private async checkEgress(): Promise<OptionalState> {
    const url = this.config.get<string>('EGRESS_HEALTH_URL');

    if (!url) {
      return 'not_configured';
    }

    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });

      return response.status < 500 ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  private async checkQueues() {
    const entries = await Promise.all(
      this.queues.map(async (queue) => {
        try {
          const counts = await withTimeout(
            queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
          );

          return [queue.name, counts] as const;
        } catch {
          return [queue.name, null] as const;
        }
      }),
    );

    return Object.fromEntries(entries);
  }

  private storageConfigured(): boolean {
    return Boolean(
      this.config.get('RECORDING_S3_BUCKET') &&
      this.config.get('RECORDING_S3_ACCESS_KEY') &&
      this.config.get('RECORDING_S3_SECRET_KEY'),
    );
  }
}
