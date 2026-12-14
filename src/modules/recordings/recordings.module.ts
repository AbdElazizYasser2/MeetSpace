import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { LivekitModule } from '../../infrastructure/livekit/livekit.module';
import { SendEmailModule } from '../../infrastructure/queues/send-email.module';
import { RecordingStorageService } from '../../infrastructure/storage/recording-storage.service';
import { AuthModule } from '../auth/auth.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { ParticipantsModule } from '../participants/participants.module';
import { RECORDINGS_QUEUE } from './helpers/recordings.constants';
import { MeetingRecordingController } from './meeting-recording.controller';
import { RecordingsController } from './recordings.controller';
import { RecordingsProcessor } from './recordings.processor';
import { RecordingsProducer } from './recordings.producer';
import { RecordingsRepository } from './recordings.repository';
import { RecordingsService } from './recordings.service';
import { Recording, RecordingSchema } from './schemas/recording.schema';
import { RecordingsAccessService } from './services/recordings-access.service';
import { RecordingsControlService } from './services/recordings-control.service';
import { RecordingsEgressService } from './services/recordings-egress.service';
import { RecordingsMailService } from './services/recordings-mail.service';
import { RecordingsMaintenanceService } from './services/recordings-maintenance.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: Recording.name, schema: RecordingSchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    ParticipantsModule,
    LivekitModule,
    SendEmailModule,
    BullModule.registerQueue({ name: RECORDINGS_QUEUE }),
  ],
  controllers: [MeetingRecordingController, RecordingsController],
  providers: [
    RecordingStorageService,
    RecordingsRepository,
    RecordingsService,
    RecordingsControlService,
    RecordingsAccessService,
    RecordingsEgressService,
    RecordingsMailService,
    RecordingsMaintenanceService,
    RecordingsProducer,
    RecordingsProcessor,
  ],
  exports: [RecordingsService],
})
export class RecordingsModule {}
