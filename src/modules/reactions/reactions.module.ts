import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { AuthModule } from '../auth/auth.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ReactionsController } from './reactions.controller';
import { ReactionsGateway } from './reactions.gateway';
import { ReactionsRepository } from './reactions.repository';
import { ReactionsService } from './reactions.service';
import {
  ReactionSummary,
  ReactionSummarySchema,
} from './schemas/reaction-summary.schema';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: ReactionSummary.name, schema: ReactionSummarySchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    RealtimeModule,
  ],
  controllers: [ReactionsController],
  providers: [ReactionsService, ReactionsRepository, ReactionsGateway],
})
export class ReactionsModule {}
