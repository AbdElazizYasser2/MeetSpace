import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SendChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;

  @IsOptional()
  @IsUUID()
  to?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  clientMessageId?: string;
}
