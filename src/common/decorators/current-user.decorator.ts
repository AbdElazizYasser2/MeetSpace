import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../constants/users.constant';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role?: UserRole;
}

export type AuthenticatedRequest = Request & {
  user: AuthenticatedUser;
  token: string;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);

export const CurrentToken = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().token,
);
