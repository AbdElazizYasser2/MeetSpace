import { IsNotEmpty, IsString, MinLength } from 'class-validator';
import { CheckEmailDto } from '../../../common/dtos/check-email.dto';

export class LoginDto extends CheckEmailDto {
  @IsString()
  @MinLength(8)
  @IsNotEmpty({ message: 'Password is required' })
  password: string;
}
