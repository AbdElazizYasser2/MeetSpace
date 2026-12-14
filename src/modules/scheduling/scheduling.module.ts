import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { SendEmailModule } from '../../infrastructure/queues/send-email.module';
import { AuthModule } from '../auth/auth.module';
import { InvitationsModule } from '../invitations/invitations.module';
import {
  Invitation,
  InvitationSchema,
} from '../invitations/schemas/invitation.schema';
import { MeetingsModule } from '../meetings/meetings.module';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import { SCHEDULING_QUEUE } from './helpers/scheduling.constants';
import { SchedulingController } from './scheduling.controller';
import { SchedulingProcessor } from './scheduling.processor';
import { SchedulingProducer } from './scheduling.producer';
import { SchedulingRepository } from './scheduling.repository';
import { SchedulingService } from './scheduling.service';
import {
  MeetingSeries,
  MeetingSeriesSchema,
} from './series/schemas/series.schema';
import { SeriesController } from './series/series.controller';
import { SeriesRepository } from './series/series.repository';
import { SeriesService } from './series/series.service';
import { SeriesGenerationService } from './series/services/series-generation.service';
import { SeriesInvitationsService } from './series/services/series-invitations.service';
import { SeriesManagementService } from './series/services/series-management.service';
import { SeriesQueryService } from './series/services/series-query.service';
import { SchedulingCalendarService } from './services/scheduling-calendar.service';
import { SchedulingHousekeepingService } from './services/scheduling-housekeeping.service';
import { SchedulingMailService } from './services/scheduling-mail.service';
import { SchedulingNotificationsService } from './services/scheduling-notifications.service';
import { SchedulingRemindersService } from './services/scheduling-reminders.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Meeting.name, schema: MeetingSchema },
        { name: Invitation.name, schema: InvitationSchema },
        { name: MeetingSeries.name, schema: MeetingSeriesSchema },
      ],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    InvitationsModule,
    SendEmailModule,
    BullModule.registerQueue({ name: SCHEDULING_QUEUE }),
  ],
  controllers: [SchedulingController, SeriesController],
  providers: [
    SchedulingService,
    SchedulingRepository,
    SchedulingCalendarService,
    SchedulingMailService,
    SchedulingRemindersService,
    SchedulingNotificationsService,
    SchedulingHousekeepingService,
    SchedulingProducer,
    SchedulingProcessor,
    SeriesService,
    SeriesRepository,
    SeriesGenerationService,
    SeriesManagementService,
    SeriesInvitationsService,
    SeriesQueryService,
  ],
  exports: [SchedulingService],
})
export class SchedulingModule {}
