import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import { ActivityLogsQueryService } from './activity-logs-query.service';
import { ActivityLogsController } from './activity-logs.controller';
import { ActivityLogsRepository } from './activity-logs.repository';
import { ActivityRecorderService } from './activity-recorder.service';
import { ActivityLog, ActivityLogSchema } from './schemas/activity-log.schema';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActivityLog.name, schema: ActivityLogSchema },
      { name: Meeting.name, schema: MeetingSchema },
    ]),
    AuthModule,
  ],
  controllers: [ActivityLogsController],
  providers: [
    ActivityLogsRepository,
    ActivityRecorderService,
    ActivityLogsQueryService,
  ],
  exports: [ActivityRecorderService],
})
export class ActivityLogsModule {}
