import { Injectable } from '@nestjs/common';
import type { InvitationStatus } from '../../common/constants/invitations.constant';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import { CreateInvitationsDto } from './dtos/create-invitations.dto';
import { InvitationsRepository } from './invitations.repository';
import { InvitationsAccessService } from './services/invitations-access.service';
import { InvitationsManagementService } from './services/invitations-management.service';

@Injectable()
export class InvitationsService {
  constructor(
    private readonly management: InvitationsManagementService,
    private readonly access: InvitationsAccessService,
    private readonly invitationsRepository: InvitationsRepository,
  ) {}

  create(hostId: string, meetingId: string, dto: CreateInvitationsDto) {
    return this.management.create(hostId, meetingId, dto);
  }

  list(
    hostId: string,
    meetingId: string,
    pagination: PaginationParams,
    status?: InvitationStatus,
  ) {
    return this.access.listForMeeting(hostId, meetingId, pagination, status);
  }

  revoke(hostId: string, meetingId: string, invitationId: string) {
    return this.management.revoke(hostId, meetingId, invitationId);
  }

  resend(hostId: string, meetingId: string, invitationId: string) {
    return this.management.resend(hostId, meetingId, invitationId);
  }

  mine(userId: string) {
    return this.access.listMine(userId);
  }

  isInvited(meetingId: string, userId: string) {
    return this.access.isInvited(meetingId, userId);
  }

  markAccepted(meetingId: string, userId: string) {
    return this.access.markAccepted(meetingId, userId);
  }

  removeForUser(userId: string, email: string) {
    return this.invitationsRepository.removeForUser(userId, email);
  }
}
