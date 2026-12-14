import { IsUUID } from 'class-validator';

export class WaitingActionDto {
  @IsUUID()
  participantId: string;
}
