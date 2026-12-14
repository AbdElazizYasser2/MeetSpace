import { HttpException } from '@nestjs/common';
import type { ErrorDetail, NormalizedError } from './error.types';
import { MAX_DETAILS } from './error.types';

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  410: 'GONE',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

const codeFor = (status: number): string =>
  STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');

const INTERNAL: NormalizedError = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Internal server error',
};

const MONGO_UNAVAILABLE = new Set([
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
  'MongoPoolClearedError',
]);

export function groupValidationMessages(messages: string[]): ErrorDetail[] {
  const byField = new Map<string | null, string[]>();

  for (const message of messages) {
    const field = /^(?:property\s+)?(\S+)\s/.exec(message)?.[1] ?? null;

    byField.set(field, [...(byField.get(field) ?? []), message]);
  }

  return [...byField.entries()]
    .slice(0, MAX_DETAILS)
    .map(([field, grouped]) => ({ field, messages: grouped }));
}

function describeKind(kind: unknown): string {
  switch (kind) {
    case 'required':
      return 'is required';
    case 'minlength':
    case 'min':
      return 'is too small or too short';
    case 'maxlength':
    case 'max':
      return 'is too large or too long';
    case 'enum':
      return 'has an unsupported value';
    default:
      return 'is invalid';
  }
}

function fromHttp(exception: HttpException): NormalizedError {
  const status = exception.getStatus();

  if (status === 500) {
    return { ...INTERNAL, cause: exception };
  }

  const response = exception.getResponse();
  const body =
    typeof response === 'object' && response !== null
      ? (response as Record<string, unknown>)
      : {};

  let message =
    typeof response === 'string'
      ? response
      : typeof body.message === 'string'
        ? body.message
        : exception.message;
  let details = Array.isArray(body.details)
    ? (body.details as ErrorDetail[]).slice(0, MAX_DETAILS)
    : undefined;
  let code = typeof body.code === 'string' ? body.code : codeFor(status);

  if (Array.isArray(body.message)) {
    details = groupValidationMessages(
      body.message.filter((item): item is string => typeof item === 'string'),
    );
    message = 'Validation failed';
    code = 'VALIDATION_FAILED';
  }

  if (status === 429) {
    message = 'Too many requests, please try again later';
  }

  return {
    status,
    code,
    message,
    ...(details ? { details } : {}),
    ...(status >= 500 ? { cause: exception } : {}),
  };
}

function fromMongo(error: unknown): NormalizedError | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const e = error as {
    name?: string;
    code?: number | string;
    keyPattern?: Record<string, unknown>;
    errors?: Record<string, { kind?: unknown; path?: string }>;
    path?: string;
  };

  if (e.code === 11000) {
    const fields = Object.keys(e.keyPattern ?? {}).slice(0, MAX_DETAILS);

    return {
      status: 409,
      code: 'DUPLICATE_RESOURCE',
      message: 'A resource with the same unique value already exists',
      details: fields.map((field) => ({
        field,
        messages: ['must be unique'],
      })),
    };
  }

  if (e.code === 112) {
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'The resource was modified by another request, please retry',
    };
  }

  if (e.name === 'ValidationError' && e.errors) {
    return {
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      details: Object.entries(e.errors)
        .slice(0, MAX_DETAILS)
        .map(([field, item]) => ({
          field: item.path ?? field,
          messages: [describeKind(item.kind)],
        })),
    };
  }

  if (e.name === 'CastError') {
    return {
      status: 400,
      code: 'INVALID_VALUE',
      message: 'Invalid value',
      details: [{ field: e.path ?? null, messages: ['has an invalid format'] }],
    };
  }

  if (e.name === 'DocumentNotFoundError') {
    return { status: 404, code: 'NOT_FOUND', message: 'Resource not found' };
  }

  if (e.name && MONGO_UNAVAILABLE.has(e.name)) {
    return {
      status: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'The service is temporarily unavailable, please try again',
      cause: error,
    };
  }

  return null;
}

function fromExternal(error: unknown): NormalizedError | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const e = error as { status?: unknown; statusCode?: unknown; type?: unknown };
  const status =
    typeof e.status === 'number'
      ? e.status
      : typeof e.statusCode === 'number'
        ? e.statusCode
        : null;

  if (
    status === null ||
    status < 400 ||
    status > 499 ||
    typeof e.type !== 'string'
  ) {
    return null;
  }

  const message =
    status === 413
      ? 'Request body is too large'
      : status === 415
        ? 'Unsupported content type or encoding'
        : 'Malformed request body';

  return { status, code: codeFor(status), message };
}

export function mapException(exception: unknown): NormalizedError {
  if (exception instanceof HttpException) {
    return fromHttp(exception);
  }

  return (
    fromMongo(exception) ??
    fromExternal(exception) ?? { ...INTERNAL, cause: exception }
  );
}
