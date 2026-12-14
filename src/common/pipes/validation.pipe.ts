import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { ErrorDetail } from '../filters/error.types';
import { MAX_DETAILS } from '../filters/error.types';

export class ValidationFailedException extends BadRequestException {
  constructor(details: ErrorDetail[]) {
    super({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      details,
    });
  }
}

export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): ErrorDetail[] {
  const result: ErrorDetail[] = [];

  for (const error of errors) {
    const field = parent ? `${parent}.${error.property}` : error.property;

    if (error.constraints) {
      result.push({ field, messages: Object.values(error.constraints) });
    }

    if (error.children?.length) {
      result.push(...flattenValidationErrors(error.children, field));
    }
  }

  return result.slice(0, MAX_DETAILS);
}

export const createValidationPipe = () =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new ValidationFailedException(flattenValidationErrors(errors)),
  });
