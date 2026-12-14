import { Logger } from '@nestjs/common';

type Env = Record<string, unknown>;

const PLACEHOLDER = /^(change[-_ ]?me|replace[-_ ]?me|your[-_ ]|todo)/i;

function text(env: Env, key: string): string {
  const value = env[key];

  return typeof value === 'string' ? value.trim() : '';
}

function hasProtocol(value: string, protocols: string[]): boolean {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function validateEnv(env: Env): Env {
  const errors: string[] = [];
  const warnings: string[] = [];
  const production = text(env, 'NODE_ENV') === 'production';

  const require = (key: string): string => {
    const value = text(env, key);

    if (!value) {
      errors.push(`${key} is required`);
    } else if (production && PLACEHOLDER.test(value)) {
      errors.push(`${key} still has a placeholder value`);
    }

    return value;
  };

  const mongo = require('MONGODB_URI');

  if (mongo && !hasProtocol(mongo, ['mongodb:', 'mongodb+srv:'])) {
    errors.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }

  if (
    production &&
    mongo &&
    !/[?&]replicaSet=/.test(mongo) &&
    !mongo.startsWith('mongodb+srv:')
  ) {
    warnings.push(
      'MONGODB_URI has no replicaSet option (transactions need a replica set)',
    );
  }

  require('REDIS_HOST');

  const jwt = require('JWT_SECRET');

  if (jwt && jwt.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters');
  }

  for (const key of ['PORT', 'JWT_EXPIRES_IN_SECONDS', 'TRUST_PROXY_HOPS']) {
    const value = text(env, key);

    if (value && !/^\d+$/.test(value)) {
      errors.push(`${key} must be a non-negative integer`);
    }
  }

  const recording = [
    'RECORDING_S3_BUCKET',
    'RECORDING_S3_ACCESS_KEY',
    'RECORDING_S3_SECRET_KEY',
  ];

  if (
    recording.some((key) => text(env, key)) &&
    recording.some((key) => !text(env, key))
  ) {
    errors.push(`${recording.join(', ')} must be set together`);
  }

  if (production) {
    const frontend = require('FRONTEND_URL');

    if (frontend && !hasProtocol(frontend, ['https:'])) {
      errors.push('FRONTEND_URL must be an https URL in production');
    }

    const livekit = require('LIVEKIT_URL');

    if (livekit && !hasProtocol(livekit, ['wss:'])) {
      errors.push('LIVEKIT_URL must be a wss:// URL in production');
    }

    require('LIVEKIT_API_KEY');
    const secret = require('LIVEKIT_API_SECRET');

    if (secret && secret.length < 32) {
      errors.push('LIVEKIT_API_SECRET must be at least 32 characters');
    }

    if (
      text(env, 'TRUST_PROXY_HOPS') === '' ||
      text(env, 'TRUST_PROXY_HOPS') === '0'
    ) {
      warnings.push(
        'TRUST_PROXY_HOPS is 0: behind a proxy every client shares one IP for rate limits',
      );
    }
  } else if (!text(env, 'LIVEKIT_URL')) {
    warnings.push('LIVEKIT_URL is not set: starting meetings will return 503');
  }

  const logger = new Logger('Config');

  for (const warning of warnings) {
    logger.warn(warning);
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n - ${errors.join('\n - ')}`);
  }

  return env;
}
