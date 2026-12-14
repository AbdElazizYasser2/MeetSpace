import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional } from 'class-validator';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class MeetingsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MEETING_STATUS)
  status?: MeetingStatus;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}
