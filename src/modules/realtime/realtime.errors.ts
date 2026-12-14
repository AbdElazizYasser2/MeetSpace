import { HttpException, Logger } from '@nestjs/common';
import type { RealtimeErrorCode } from './realtime.types';

export class RealtimeError extends Error {
  constructor(
    readonly code: RealtimeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function toAckError(
  error: unknown,
  logger: Logger,
): { code: RealtimeErrorCode; message: string } {
  if (error instanceof RealtimeError) {
    return { code: error.code, message: error.message };
  }

  if (error instanceof HttpException) {
    const status = error.getStatus();

    if (status < 500) {
      const code: RealtimeErrorCode =
        status === 404
          ? 'NOT_FOUND'
          : status === 403
            ? 'FORBIDDEN'
            : status === 409
              ? 'CONFLICT'
              : 'INVALID_PAYLOAD';

      return { code, message: error.message };
    }
  }

  logger.error(
    'Unexpected realtime error',
    error instanceof Error ? error.stack : String(error),
  );

  return { code: 'INTERNAL', message: 'Something went wrong' };
}
