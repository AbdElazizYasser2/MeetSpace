import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { LivekitModule } from '../../infrastructure/livekit/livekit.module';
import { AuthModule } from '../auth/auth.module';
import { User, UserSchema } from '../users/schemas/users.schema';
import { MEETING_LIFECYCLE_QUEUE } from './helpers/meetings.constants';
import { MeetingsController } from './meetings.controller';
import { MeetingsProcessor } from './meetings.processor';
import { MeetingsProducer } from './meetings.producer';
import { MeetingsRepository } from './meetings.repository';
import { MeetingsService } from './meetings.service';
import { Meeting, MeetingSchema } from './schemas/meeting.schema';
import { MeetingsLifecycleService } from './services/meetings-lifecycle.service';
import { MeetingsManagementService } from './services/meetings-management.service';
import { MeetingsQueryService } from './services/meetings-query.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Meeting.name, schema: MeetingSchema },
        { name: User.name, schema: UserSchema },
      ],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    LivekitModule,
    BullModule.registerQueue({ name: MEETING_LIFECYCLE_QUEUE }),
  ],
  controllers: [MeetingsController],
  providers: [
    MeetingsService,
    MeetingsRepository,
    MeetingsQueryService,
    MeetingsManagementService,
    MeetingsLifecycleService,
    MeetingsProducer,
    MeetingsProcessor,
  ],
  exports: [MeetingsService],
})
export class MeetingsModule {}
