import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import {
  ChatMessage,
  ChatMessageSchema,
} from '../chat/schemas/chat-message.schema';
import {
  Invitation,
  InvitationSchema,
} from '../invitations/schemas/invitation.schema';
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
import { MeetingHistoryController } from './meeting-history.controller';
import { MeetingHistoryRepository } from './meeting-history.repository';
import { MeetingHistoryService } from './meeting-history.service';
import { HistoryAttendanceService } from './services/history-attendance.service';
import { HistoryDetailService } from './services/history-detail.service';
import { HistoryListService } from './services/history-list.service';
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
        { name: Invitation.name, schema: InvitationSchema },
      ],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
  ],
  controllers: [MeetingHistoryController],
  providers: [
    MeetingHistoryRepository,
    MeetingHistoryService,
    HistoryListService,
    HistoryDetailService,
    HistoryAttendanceService,
  ],
  exports: [MeetingHistoryService],
})
export class MeetingHistoryModule {}
