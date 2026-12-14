import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { ParticipantsModule } from '../participants/participants.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { WaitingRoomGateway } from './waiting-room.gateway';
import { WaitingRoomService } from './waiting-room.service';

@Module({
  imports: [AuthModule, MeetingsModule, ParticipantsModule, RealtimeModule],
  providers: [WaitingRoomService, WaitingRoomGateway],
})
export class WaitingRoomModule {}
