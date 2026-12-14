import { IsIn } from 'class-validator';
import type { ParticipantRole } from '../../../common/constants/participants.constant';
import { PARTICIPANT_ROLE } from '../../../common/constants/participants.constant';

export class SetParticipantRoleDto {
  @IsIn([PARTICIPANT_ROLE.CO_HOST, PARTICIPANT_ROLE.PARTICIPANT])
  role: ParticipantRole;
}
