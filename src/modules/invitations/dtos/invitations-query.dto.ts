import { IsEnum, IsOptional } from 'class-validator';
import type { InvitationStatus } from '../../../common/constants/invitations.constant';
import { INVITATION_STATUS } from '../../../common/constants/invitations.constant';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto';

export class InvitationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(INVITATION_STATUS)
  status?: InvitationStatus;
}
