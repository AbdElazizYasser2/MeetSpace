import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { Catch, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseWsExceptionFilter } from '@nestjs/websockets';
import type { Request, Response } from 'express';
import { mapException } from './error-mapper';

function describe(error: unknown): { name: string; message: string } {
  return error instanceof Error
    ? { name: error.name, message: error.message }
    : { name: 'Unknown', message: String(error) };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');
  private readonly wsFilter = new BaseWsExceptionFilter();
  private readonly production: boolean;

  constructor(config: ConfigService) {
    this.production = config.get<string>('NODE_ENV') === 'production';
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'ws') {
      this.wsFilter.catch(exception, host);
      return;
    }

    if (host.getType() !== 'http') {
      return;
    }

    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();

    if (res.headersSent) {
      return;
    }

    const error = mapException(exception);
    const requestId = req.id ?? null;
    const original = error.cause ?? exception;

    if (error.status >= 500) {
      this.logger.error(
        `[${requestId ?? '-'}] ${req.method} ${req.path} -> ${error.status} ${error.code}`,
        original instanceof Error ? original.stack : String(original),
      );
    }

    res.status(error.status).json({
      statusCode: error.status,
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
      requestId,
      path: req.path,
      timestamp: new Date().toISOString(),
      ...(!this.production && error.status >= 500
        ? { debug: describe(original) }
        : {}),
    });
  }
}
