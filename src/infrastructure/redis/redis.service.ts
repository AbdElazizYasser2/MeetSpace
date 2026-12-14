import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';

@Injectable()
export class RedisService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async set(key: string, value: unknown, ttlSeconds = 3600) {
    await this.cache.set(key, value, ttlSeconds * 1000);
  }

  async get<T = any>(key: string): Promise<T | undefined> {
    return this.cache.get<T>(key);
  }

  async del(key: string) {
    await this.cache.del(key);
  }
}
