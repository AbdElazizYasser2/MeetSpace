import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './common/config/env.validation';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { DatabaseModule } from './infrastructure/database/database.module';
import { DomainEventsModule } from './infrastructure/events/domain-events.module';
import { LivekitModule } from './infrastructure/livekit/livekit.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { SendEmailModule } from './infrastructure/queues/send-email.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { ActivityLogsModule } from './modules/activity-logs/activity-logs.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChatModule } from './modules/chat/chat.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { MeetingHistoryModule } from './modules/meeting-history/meeting-history.module';
import { MeetingsModule } from './modules/meetings/meetings.module';
import { ParticipantsModule } from './modules/participants/participants.module';
import { ReactionsModule } from './modules/reactions/reactions.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { RecordingsModule } from './modules/recordings/recordings.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SchedulingModule } from './modules/scheduling/scheduling.module';
import { UsersModule } from './modules/users/users.module';
import { WaitingRoomModule } from './modules/waiting-room/waiting-room.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', '127.0.0.1'),
          port: Number(config.get('REDIS_PORT', 6379)),
        },
      }),
    }),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 10 }]),
    AuthModule,
    MeetingsModule,
    UsersModule,
    WaitingRoomModule,
    InvitationsModule,
    ParticipantsModule,
    ChatModule,
    ReactionsModule,
    RecordingsModule,
    MeetingHistoryModule,
    ActivityLogsModule,
    SchedulingModule,
    ReportsModule,
    DatabaseModule,
    RedisModule,
    LivekitModule,
    SendEmailModule,
    StorageModule,
    MailModule,
    DomainEventsModule,
    RealtimeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
