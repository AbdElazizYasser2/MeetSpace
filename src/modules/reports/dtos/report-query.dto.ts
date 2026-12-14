import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional, IsTimeZone } from 'class-validator';
import type { ReportGroupBy } from '../../../common/constants/reports.constant';
import { REPORT_GROUP_BY } from '../../../common/constants/reports.constant';

export class ReportQueryDto {
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @IsOptional()
  @IsEnum(REPORT_GROUP_BY)
  groupBy?: ReportGroupBy;

  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}
