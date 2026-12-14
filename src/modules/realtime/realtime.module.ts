import { Module } from '@nestjs/common';
import { RealtimeRedisService } from '../../infrastructure/realtime/realtime-redis.service';
import { AuthModule } from '../auth/auth.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { ParticipantsModule } from '../participants/participants.module';
import { RecordingsModule } from '../recordings/recordings.module';
import { RealtimeAccessService } from './realtime-access.service';
import { RealtimeAuthService } from './realtime-auth.service';
import { RealtimeSessionService } from './realtime-session.service';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [AuthModule, MeetingsModule, ParticipantsModule, RecordingsModule],
  providers: [
    RealtimeRedisService,
    RealtimeAuthService,
    RealtimeAccessService,
    RealtimeSessionService,
    RealtimeGateway,
  ],
  exports: [RealtimeSessionService, RealtimeRedisService],
})
export class RealtimeModule {}
