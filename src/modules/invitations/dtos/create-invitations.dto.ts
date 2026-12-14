import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { MAX_EMAILS_PER_REQUEST } from '../helpers/invitations.constants';

export class CreateInvitationsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_EMAILS_PER_REQUEST)
  @IsEmail({}, { each: true })
  @MaxLength(254, { each: true })
  emails: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
