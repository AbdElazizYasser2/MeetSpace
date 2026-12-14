import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';

const SKIPPED_KEYS = new Set([
  'password',
  'newPassword',
  'currentPassword',
  'passwordHash',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function trimDeep(value: unknown, key?: string): unknown {
  if (typeof value === 'string') {
    return key && SKIPPED_KEYS.has(key) ? value : value.trim();
  }

  if (Array.isArray(value)) {
    return value.map((item) => trimDeep(item, key));
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, trimDeep(v, k)]),
    );
  }

  return value;
}

@Injectable()
export class TrimPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom') {
      return value;
    }

    if (typeof value === 'string' && metadata.data) {
      return SKIPPED_KEYS.has(metadata.data) ? value : value.trim();
    }

    return trimDeep(value);
  }
}
