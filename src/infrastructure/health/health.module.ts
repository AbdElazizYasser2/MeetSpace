import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { LivekitModule } from '../../infrastructure/livekit/livekit.module';
import { ACCOUNT_CLEANUP_QUEUE } from '../../modules/account-cleanup/account-cleanup.constants';
import { AuthModule } from '../../modules/auth/auth.module';
import { MEETING_LIFECYCLE_QUEUE } from '../../modules/meetings/helpers/meetings.constants';
import { RealtimeModule } from '../../modules/realtime/realtime.module';
import { RECORDINGS_QUEUE } from '../../modules/recordings/helpers/recordings.constants';
import { SCHEDULING_QUEUE } from '../../modules/scheduling/helpers/scheduling.constants';
import { LIVEKIT_RECONCILE_QUEUE } from '../webhooks/helpers/webhooks.constants';
import { HEALTH_QUEUES } from './health.constants';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

const QUEUES = [
  MEETING_LIFECYCLE_QUEUE,
  LIVEKIT_RECONCILE_QUEUE,
  SCHEDULING_QUEUE,
  RECORDINGS_QUEUE,
  ACCOUNT_CLEANUP_QUEUE,
];

@Module({
  imports: [
    AuthModule,
    LivekitModule,
    RealtimeModule,
    ...QUEUES.map((name) => BullModule.registerQueue({ name })),
  ],
  controllers: [HealthController],
  providers: [
    HealthService,
    {
      provide: HEALTH_QUEUES,
      inject: QUEUES.map((name) => getQueueToken(name)),
      useFactory: (...queues: Queue[]) => queues,
    },
  ],
})
export class HealthModule {}
