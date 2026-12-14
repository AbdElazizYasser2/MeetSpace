import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';

import {
  catchError,
  Observable,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';

import { CommonMessages } from '../constants/messages.constant';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      timeout(10_000),
      catchError((error: unknown) =>
        error instanceof TimeoutError
          ? throwError(
              () => new RequestTimeoutException(CommonMessages.REQUEST_TIMEOUT),
            )
          : throwError(() => error),
      ),
    );
  }
}
