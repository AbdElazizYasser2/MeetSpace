import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RedisModule } from '../../infrastructure/redis/redis.module';
import {
  AccountDeletion,
  AccountDeletionSchema,
} from '../account-cleanup/schemas/account-deletion.schema';
import { AuthModule } from '../auth/auth.module';
import {
  ChatMessage,
  ChatMessageSchema,
} from '../chat/schemas/chat-message.schema';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import {
  Participant,
  ParticipantSchema,
} from '../participants/schemas/participant.schema';
import {
  ReactionSummary,
  ReactionSummarySchema,
} from '../reactions/schemas/reaction-summary.schema';
import {
  Recording,
  RecordingSchema,
} from '../recordings/schemas/recording.schema';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';
import { AdminReportService } from './services/admin-report.service';
import { AttendeeReportService } from './services/attendee-report.service';
import { HostReportService } from './services/host-report.service';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Meeting.name, schema: MeetingSchema },
        { name: Participant.name, schema: ParticipantSchema },
        { name: ChatMessage.name, schema: ChatMessageSchema },
        { name: ReactionSummary.name, schema: ReactionSummarySchema },
        { name: Recording.name, schema: RecordingSchema },
        { name: AccountDeletion.name, schema: AccountDeletionSchema },
      ],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    RedisModule,
  ],
  controllers: [ReportsController],
  providers: [
    ReportsRepository,
    ReportsService,
    HostReportService,
    AttendeeReportService,
    AdminReportService,
  ],
  exports: [ReportsService],
})
export class ReportsModule {}
