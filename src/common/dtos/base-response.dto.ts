import { Expose } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

export class BaseResponseDto {
  @IsOptional()
  @IsString()
  @Expose()
  message?: string;

  @IsOptional()
  @IsBoolean()
  @Expose()
  success?: boolean;

  @IsOptional()
  @IsString()
  @Expose()
  timestamp?: string;

  @IsOptional()
  @IsInt()
  @Expose()
  statusCode?: number;
}
