import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import type {
  UserRole,
  UserStatus,
} from '../../../common/constants/users.constant';
import {
  USER_ROLE,
  USER_STATUS,
} from '../../../common/constants/users.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class AdminUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(USER_STATUS)
  status?: UserStatus;

  @IsOptional()
  @IsEnum(USER_ROLE)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
