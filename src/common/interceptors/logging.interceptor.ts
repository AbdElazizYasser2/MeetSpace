import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';

import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

interface RequestWithId extends Request {
  id?: string;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const httpContext = context.switchToHttp();

    const request = httpContext.getRequest<RequestWithId>();
    const response = httpContext.getResponse<Response>();

    const requestId = request.id ?? '-';
    const method = request.method;
    const url = request.originalUrl;
    const start = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(
            `[${requestId}] ${method} ${url} ${response.statusCode} ${Date.now() - start}ms`,
          );
        },

        error: (err: Error) => {
          this.logger.warn(
            `[${requestId}] ${method} ${url} failed after ${Date.now() - start}ms: ${err.message}`,
          );
        },
      }),
    );
  }
}
