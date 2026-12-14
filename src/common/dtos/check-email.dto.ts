import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CheckEmailDto {
  @IsString()
  @IsNotEmpty({ message: 'Email is required' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @MaxLength(254)
  email: string;
}
