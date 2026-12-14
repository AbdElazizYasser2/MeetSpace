import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { LivekitModule } from '../../infrastructure/livekit/livekit.module';
import { MeetingsModule } from '../../modules/meetings/meetings.module';
import { ParticipantsModule } from '../../modules/participants/participants.module';
import { LIVEKIT_RECONCILE_QUEUE } from './helpers/webhooks.constants';
import { LivekitReconcileProcessor } from './livekit-reconcile.processor';
import { LivekitReconcileProducer } from './livekit-reconcile.producer';
import { LivekitWebhookController } from './livekit-webhook.controller';
import { LivekitReconcileService } from './services/livekit-reconcile.service';
import { LivekitWebhookService } from './services/livekit-webhook.service';
import { RecordingsModule } from '../../modules/recordings/recordings.module';

@Module({
  imports: [
    MeetingsModule,
    ParticipantsModule,
    LivekitModule,
    RecordingsModule,
    BullModule.registerQueue({ name: LIVEKIT_RECONCILE_QUEUE }),
  ],
  controllers: [LivekitWebhookController],
  providers: [
    LivekitWebhookService,
    LivekitReconcileService,
    LivekitReconcileProducer,
    LivekitReconcileProcessor,
  ],
})
export class WebhooksModule {}
