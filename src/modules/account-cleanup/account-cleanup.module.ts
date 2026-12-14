import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { AuthModule } from '../auth/auth.module';
import { ChatModule } from '../chat/chat.module';
import { InvitationsModule } from '../invitations/invitations.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { ParticipantsModule } from '../participants/participants.module';
import { RecordingsModule } from '../recordings/recordings.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { ACCOUNT_CLEANUP_QUEUE } from './account-cleanup.constants';
import { AccountCleanupProcessor } from './account-cleanup.processor';
import { AccountCleanupProducer } from './account-cleanup.producer';
import { AccountCleanupRepository } from './account-cleanup.repository';
import { AccountCleanupService } from './account-cleanup.service';
import {
  AccountDeletion,
  AccountDeletionSchema,
} from './schemas/account-deletion.schema';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: AccountDeletion.name, schema: AccountDeletionSchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    SchedulingModule,
    InvitationsModule,
    ParticipantsModule,
    ChatModule,
    RecordingsModule,
    BullModule.registerQueue({ name: ACCOUNT_CLEANUP_QUEUE }),
  ],
  providers: [
    AccountCleanupRepository,
    AccountCleanupService,
    AccountCleanupProducer,
    AccountCleanupProcessor,
  ],
  exports: [AccountCleanupService],
})
export class AccountCleanupModule {}
