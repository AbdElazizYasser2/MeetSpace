import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_PARTICIPANTS_LIMIT } from '../helpers/meetings.constants';

export class MeetingSettingsDto {
  @IsOptional()
  @IsBoolean()
  waitingRoomEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  muteOnEntry?: boolean;

  @IsOptional()
  @IsBoolean()
  chatEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  recordingAllowed?: boolean;

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(MAX_PARTICIPANTS_LIMIT)
  maxParticipants?: number;
}
