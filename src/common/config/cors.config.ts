import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

const DEV_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];

const MAX_TRUSTED_HOPS = 5;

export function parseTrustProxyHops(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return 0;
  }

  const hops = Number(raw);

  if (!Number.isInteger(hops) || hops < 0 || hops > MAX_TRUSTED_HOPS) {
    throw new Error(
      `TRUST_PROXY_HOPS must be an integer between 0 and ${MAX_TRUSTED_HOPS}`,
    );
  }

  return hops;
}

function normalizeOrigin(value: string, isProd: boolean): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid CORS origin: "${value}"`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`CORS origin must be http(s): "${value}"`);
  }

  if (isProd && url.protocol !== 'https:') {
    throw new Error(`CORS origin must use https in production: "${value}"`);
  }

  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`CORS origin must not include a path: "${value}"`);
  }

  return url.origin;
}

export function resolveAllowedOrigins(
  corsOrigins: string | undefined,
  frontendUrl: string | undefined,
  isProd: boolean,
): string[] {
  const configured = (corsOrigins || frontendUrl || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => normalizeOrigin(value, isProd));

  if (configured.length > 0) {
    return [...new Set(configured)];
  }

  if (isProd) {
    throw new Error('CORS_ORIGINS or FRONTEND_URL must be set in production');
  }

  return DEV_ORIGINS;
}

export function buildCorsOptions(origins: string[]): CorsOptions {
  const allowed = new Set(origins);

  return {
    origin: (origin, callback) => {
      callback(null, !origin || allowed.has(origin));
    },

    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Request-Id'],

    exposedHeaders: ['X-Request-Id'],

    credentials: false,

    maxAge: 86_400,
  };
}
