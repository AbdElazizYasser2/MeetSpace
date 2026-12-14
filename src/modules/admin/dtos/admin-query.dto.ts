import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';
import { RECORDING_STATUS } from '../../../common/constants/recordings.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class AdminMeetingsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MEETING_STATUS)
  status?: MeetingStatus;

  @IsOptional()
  @IsUUID()
  hostId?: string;

  @IsOptional()
  @IsUUID()
  seriesId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class AdminRecordingsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(RECORDING_STATUS)
  status?: RecordingStatus;

  @IsOptional()
  @IsUUID()
  hostId?: string;

  @IsOptional()
  @IsUUID()
  meetingId?: string;
}

export class AdminDeletionsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  stuck?: boolean;
}
