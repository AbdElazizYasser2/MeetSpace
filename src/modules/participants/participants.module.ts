import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { LivekitModule } from '../../infrastructure/livekit/livekit.module';
import { AuthModule } from '../auth/auth.module';
import { InvitationsModule } from '../invitations/invitations.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { ParticipantsController } from './participants.controller';
import { ParticipantsRepository } from './participants.repository';
import { ParticipantsService } from './participants.service';
import { Participant, ParticipantSchema } from './schemas/participant.schema';
import { ParticipantsJoinService } from './services/participants-join.service';
import { ParticipantsModerationService } from './services/participants-moderation.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: Participant.name, schema: ParticipantSchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    LivekitModule,
    InvitationsModule,
  ],
  controllers: [ParticipantsController],
  providers: [
    ParticipantsService,
    ParticipantsRepository,
    ParticipantsJoinService,
    ParticipantsModerationService,
  ],
  exports: [ParticipantsService],
})
export class ParticipantsModule {}
