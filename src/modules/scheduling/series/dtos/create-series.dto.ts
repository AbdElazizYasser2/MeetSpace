import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsTimeZone,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { RecurrenceFrequency } from '../../../../common/constants/series.constant';
import { RECURRENCE_FREQUENCY } from '../../../../common/constants/series.constant';
import { MeetingSettingsDto } from '../../../meetings/dtos/meeting-settings.dto';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../helpers/series.constants';

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class RecurrenceDto {
  @IsEnum(RECURRENCE_FREQUENCY)
  frequency: RecurrenceFrequency;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  interval?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  daysOfWeek?: number[];

  @IsOptional()
  @Matches(DATE_PATTERN)
  until?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  count?: number;
}

export class CreateSeriesDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @Matches(DATE_PATTERN)
  startDate: string;

  @Matches(TIME_PATTERN)
  startTime: string;

  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  durationMinutes: number;

  @ValidateNested()
  @Type(() => RecurrenceDto)
  recurrence: RecurrenceDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MeetingSettingsDto)
  settings?: MeetingSettingsDto;
}
