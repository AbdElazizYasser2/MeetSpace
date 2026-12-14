import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseMessages } from '../constants/messages.constant';

interface MongoError {
  code?: number;
  name?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const httpException = this.mapException(exception);

    const status = httpException.getStatus();
    const exceptionResponse = httpException.getResponse();

    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : ((exceptionResponse as { message?: string | string[] }).message ??
          httpException.message);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} - ${
          exception instanceof Error ? exception.stack : String(exception)
        }`,
      );
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
    });
  }

  private mapException(exception: unknown): HttpException {
    if (exception instanceof HttpException) {
      return exception;
    }

    if (this.isMongoError(exception)) {
      switch (exception.code) {
        case 11000:
          return new ConflictException(DatabaseMessages.RESOURCE_EXISTS);

        case 121:
          return new ConflictException(DatabaseMessages.DATABASE_ERROR);
      }

      switch (exception.name) {
        case 'ValidationError':
          return new ConflictException(DatabaseMessages.DATABASE_ERROR);

        case 'CastError':
          return new NotFoundException(DatabaseMessages.RESOURCE_NOT_FOUND);
      }
    }

    this.logger.error(
      'Unexpected exception',
      exception instanceof Error ? exception.stack : String(exception),
    );

    return new InternalServerErrorException(DatabaseMessages.DATABASE_ERROR);
  }

  private isMongoError(error: unknown): error is MongoError {
    return (
      typeof error === 'object' &&
      error !== null &&
      ('code' in error || 'name' in error)
    );
  }
}
