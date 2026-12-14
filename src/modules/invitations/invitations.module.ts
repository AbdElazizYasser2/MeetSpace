import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';
import { SendEmailModule } from '../../infrastructure/queues/send-email.module';
import { AuthModule } from '../auth/auth.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { InvitationsController } from './invitations.controller';
import { InvitationsRepository } from './invitations.repository';
import { InvitationsService } from './invitations.service';
import { Invitation, InvitationSchema } from './schemas/invitation.schema';
import { InvitationsAccessService } from './services/invitations-access.service';
import { InvitationsMailService } from './services/invitations-mail.service';
import { InvitationsManagementService } from './services/invitations-management.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: Invitation.name, schema: InvitationSchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    MeetingsModule,
    SendEmailModule,
  ],
  controllers: [InvitationsController],
  providers: [
    InvitationsService,
    InvitationsRepository,
    InvitationsAccessService,
    InvitationsManagementService,
    InvitationsMailService,
  ],
  exports: [InvitationsService],
})
export class InvitationsModule {}
