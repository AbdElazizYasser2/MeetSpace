import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';
import { RECORDING_STATUS } from '../../../common/constants/recordings.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class RecordingsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(RECORDING_STATUS)
  status?: RecordingStatus;
}

export class DownloadQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  inline?: boolean;
}

export class UpdateRecordingDto {
  @IsBoolean()
  shared: boolean;
}
