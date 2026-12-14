import { IsEnum, IsOptional } from 'class-validator';
import type { ParticipantStatus } from '../../../common/constants/participants.constant';
import { PARTICIPANT_STATUS } from '../../../common/constants/participants.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class ParticipantsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(PARTICIPANT_STATUS)
  status?: ParticipantStatus;
}
