import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import type { UserDocument } from '../../modules/users/schemas/users.schema';
import { User } from '../../modules/users/schemas/users.schema';
import { AuthMessages } from '../constants/messages.constant';
import { ROLES_KEY } from '../constants/roles.constant';
import type { UserRole, UserStatus } from '../constants/users.constant';
import { USER_STATUS } from '../constants/users.constant';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';

@Injectable()
export class RoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectModel(User.name, DATABASE_CONNECTION_NAME)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!req.user) {
      throw new ForbiddenException(AuthMessages.USER_NOT_AUTHENTICATED);
    }

    const dbUser = await this.userModel
      .findOne({ _id: req.user.id, deletedAt: null })
      .select('role status')
      .lean<{ role: UserRole; status: UserStatus }>()
      .exec();

    if (
      !dbUser ||
      dbUser.status !== USER_STATUS.ACTIVE ||
      !requiredRoles.includes(dbUser.role)
    ) {
      throw new ForbiddenException(AuthMessages.INSUFFICIENT_PERMISSIONS);
    }

    req.user.role = dbUser.role;

    return true;
  }
}
