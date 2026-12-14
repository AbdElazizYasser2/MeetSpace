import { IsIn, IsUUID } from 'class-validator';
import type { ReactionType } from '../helpers/reactions.constants';
import { REACTION_TYPES } from '../helpers/reactions.constants';

export class SendReactionDto {
  @IsIn(REACTION_TYPES)
  reaction: ReactionType;
}

export class LowerHandDto {
  @IsUUID()
  userId: string;
}
