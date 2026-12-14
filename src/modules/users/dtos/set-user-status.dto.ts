import { IsIn } from 'class-validator';
import type { UserStatus } from '../../../common/constants/users.constant';
import { USER_STATUS } from '../../../common/constants/users.constant';

export class SetUserStatusDto {
  @IsIn([USER_STATUS.ACTIVE, USER_STATUS.SUSPENDED])
  status: UserStatus;
}
