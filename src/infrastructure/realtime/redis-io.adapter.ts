import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { ServerOptions } from 'socket.io';

const CONNECT_TIMEOUT_MS = 10_000;
const MAX_PAYLOAD_BYTES = 16 * 1024;

function resolveOrigins(config: ConfigService): string[] {
  const raw =
    config.get<string>('CORS_ORIGINS') ||
    config.get<string>('FRONTEND_URL') ||
    '';

  const list = raw
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (list.length > 0) {
    return [...new Set(list)];
  }

  if (config.get<string>('NODE_ENV') === 'production') {
    throw new Error('CORS_ORIGINS or FRONTEND_URL must be set in production');
  }

  return ['http://localhost:3000', 'http://localhost:5173'];
}

function waitUntilReady(client: Redis): Promise<void> {
  if (client.status === 'ready') {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Redis connection timed out')),
      CONNECT_TIMEOUT_MS,
    );

    client.once('ready', () => {
      clearTimeout(timer);
      resolve();
    });

    client.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export class RedisIoAdapter extends IoAdapter {
  private readonly adapterLogger = new Logger(RedisIoAdapter.name);
  private readonly origins: string[];
  private pub?: Redis;
  private sub?: Redis;
  private adapterConstructor?: ReturnType<typeof createAdapter>;

  constructor(
    app: INestApplicationContext,
    private readonly config: ConfigService,
  ) {
    super(app);
    this.origins = resolveOrigins(config);
  }

  async connectToRedis(): Promise<void> {
    const pub = new Redis({
      host: this.config.get<string>('REDIS_HOST', 'localhost'),
      port: Number(this.config.get('REDIS_PORT', 6379)),
      retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
    });

    const sub = pub.duplicate();

    for (const client of [pub, sub]) {
      client.on('error', (err) =>
        this.adapterLogger.error(`Socket.IO Redis error: ${err.message}`),
      );
    }

    await Promise.all([waitUntilReady(pub), waitUntilReady(sub)]);

    this.pub = pub;
    this.sub = sub;
    this.adapterConstructor = createAdapter(pub, sub);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const serverOptions = Object.assign({}, options, {
      path: options?.path ?? '/socket.io',
      cors: {
        origin: this.origins,
        methods: ['GET', 'POST'],
        credentials: false,
      },
      transports: ['websocket'] as const,
      maxHttpBufferSize: MAX_PAYLOAD_BYTES,
    }) as ServerOptions;

    const server = super.createIOServer(port, serverOptions);

    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }

    return server;
  }

  async dispose(): Promise<void> {
    await super.dispose();

    for (const client of [this.pub, this.sub]) {
      await client?.quit().catch(() => client.disconnect());
    }
  }
}
