import { Injectable } from '@nestjs/common';
import type { UserStatus } from '../../common/constants/users.constant';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import { ChangePasswordDto } from './../auth/dtos/change-password.dto';
import { UpdateProfileDto } from './dtos/update-profile.dto';
import type { AdminUsersFilter } from './helpers/users.types';
import { UsersAccountService } from './services/users-account.service';
import { UsersAdminService } from './services/users-admin.service';
import { UsersProfileService } from './services/users-profile.service';
import { UsersSecurityService } from './services/users-security.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly profile: UsersProfileService,
    private readonly security: UsersSecurityService,
    private readonly account: UsersAccountService,
    private readonly admin: UsersAdminService,
  ) {}

  getMe(userId: string) {
    return this.profile.getMe(userId);
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.profile.update(userId, dto);
  }

  changePassword(userId: string, dto: ChangePasswordDto) {
    return this.security.changePassword(userId, dto);
  }

  requestEmailVerification(userId: string) {
    return this.security.requestEmailVerification(userId);
  }

  verifyEmail(token: string) {
    return this.security.verifyEmail(token);
  }

  deleteMine(userId: string, password: string) {
    return this.account.deleteMine(userId, password);
  }

  findAll(pagination: PaginationParams, filter?: AdminUsersFilter) {
    return this.admin.findAll(pagination, filter);
  }

  findOne(id: string) {
    return this.admin.findOne(id);
  }

  setStatus(admin: AuthenticatedUser, id: string, status: UserStatus) {
    return this.admin.setStatus(admin, id, status);
  }

  deleteByAdmin(admin: AuthenticatedUser, id: string) {
    return this.account.deleteByAdmin(admin, id);
  }
}
