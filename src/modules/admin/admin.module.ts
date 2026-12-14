import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountCleanupModule } from '../account-cleanup/account-cleanup.module';
import { AuthModule } from '../auth/auth.module';
import {
  ChatMessage,
  ChatMessageSchema,
} from '../chat/schemas/chat-message.schema';
import { MeetingsModule } from '../meetings/meetings.module';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import {
  Participant,
  ParticipantSchema,
} from '../participants/schemas/participant.schema';
import { RecordingsModule } from '../recordings/recordings.module';
import {
  Recording,
  RecordingSchema,
} from '../recordings/schemas/recording.schema';
import { UsersModule } from '../users/users.module';
import { AdminRepository } from './admin.repository';
import { AdminDeletionsController } from './admin-deletions.controller';
import { AdminMeetingsController } from './admin-meetings.controller';
import { AdminRecordingsController } from './admin-recordings.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminDeletionsService } from './services/admin-deletions.service';
import { AdminMeetingsService } from './services/admin-meetings.service';
import { AdminRecordingsService } from './services/admin-recordings.service';
import { AdminUsersService } from './services/admin-users.service';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Meeting.name, schema: MeetingSchema },
        { name: Participant.name, schema: ParticipantSchema },
        { name: Recording.name, schema: RecordingSchema },
        { name: ChatMessage.name, schema: ChatMessageSchema },
      ],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    UsersModule,
    MeetingsModule,
    RecordingsModule,
    AccountCleanupModule,
  ],
  controllers: [
    AdminUsersController,
    AdminMeetingsController,
    AdminRecordingsController,
    AdminDeletionsController,
  ],
  providers: [
    AdminRepository,
    AdminUsersService,
    AdminMeetingsService,
    AdminRecordingsService,
    AdminDeletionsService,
  ],
})
export class AdminModule {}
