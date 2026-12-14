import { Expose, Type } from 'class-transformer';
import { IsObject, IsString, ValidateNested } from 'class-validator';

import { BaseResponseDto } from '../../../common/dtos/base-response.dto';
import { AuthUserDto } from './auth-user.dto';

export class AuthResponseDto extends BaseResponseDto {
  @Expose()
  @IsString()
  accessToken: string;

  @Expose()
  @IsObject()
  @ValidateNested()
  @Type(() => AuthUserDto)
  user: AuthUserDto;
}
