import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RealtimeError } from './realtime.errors';

export function parsePayload<T extends object>(
  type: new () => T,
  body: unknown,
): T {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new RealtimeError('INVALID_PAYLOAD', 'Invalid payload');
  }

  const instance = plainToInstance(type, body);
  const errors = validateSync(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  if (errors.length > 0) {
    const message =
      Object.values(errors[0].constraints ?? {})[0] ?? 'Invalid payload';

    throw new RealtimeError('INVALID_PAYLOAD', message);
  }

  return instance;
}
