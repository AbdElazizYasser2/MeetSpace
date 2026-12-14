import type { ConfigService } from '@nestjs/config';

export function resolveOrigins(config: ConfigService): string[] {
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
