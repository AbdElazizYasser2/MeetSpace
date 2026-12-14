import { IsEnum, IsOptional } from 'class-validator';
import type { MeetingStatus } from '../../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../../common/constants/meetings.constant';
import type { SeriesStatus } from '../../../../common/constants/series.constant';
import { SERIES_STATUS } from '../../../../common/constants/series.constant';
import { PaginationQueryDto } from '../../../../common/dtos/pagination-query.dto';

export class SeriesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(SERIES_STATUS)
  status?: SeriesStatus;
}

export class OccurrencesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MEETING_STATUS)
  status?: MeetingStatus;
}
