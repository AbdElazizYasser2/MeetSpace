import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { INVITATION_STATUS } from '../../../common/constants/invitations.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { InvitationMessages } from '../../../common/constants/messages.constant';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import { CreateInvitationsDto } from '../dtos/create-invitations.dto';
import {
  MAX_INVITATIONS_PER_MEETING,
  MAX_SENDS_PER_INVITATION,
  RESEND_COOLDOWN_MS,
} from '../helpers/invitations.constants';
import type { HostIdentity, InviteResult } from '../helpers/invitations.types';
import {
  normalizeEmails,
  toInvitationView,
} from '../helpers/invitations.utils';
import { InvitationsRepository } from '../invitations.repository';
import type { Invitation } from '../schemas/invitation.schema';
import { InvitationsAccessService } from './invitations-access.service';
import { InvitationsMailService } from './invitations-mail.service';

@Injectable()
export class InvitationsManagementService {
  constructor(
    private readonly invitationsRepository: InvitationsRepository,
    private readonly access: InvitationsAccessService,
    private readonly mail: InvitationsMailService,
  ) {}

  async create(hostId: string, meetingId: string, dto: CreateInvitationsDto) {
    const { meeting, host } = await this.loadForInviting(hostId, meetingId);

    const emails = normalizeEmails(dto.emails);
    const hostEmail = host.email.toLowerCase();
    const message = dto.message?.trim() || null;

    const existing = await this.invitationsRepository.findByEmails(
      meetingId,
      emails,
    );
    const existingByEmail = new Map(existing.map((item) => [item.email, item]));

    const adding = emails.filter(
      (email) =>
        email !== hostEmail &&
        (!existingByEmail.has(email) ||
          existingByEmail.get(email)?.status === INVITATION_STATUS.REVOKED),
    ).length;

    if (
      (await this.invitationsRepository.countActive(meetingId)) + adding >
      MAX_INVITATIONS_PER_MEETING
    ) {
      throw new ConflictException(InvitationMessages.TOO_MANY);
    }

    const userIds = await this.invitationsRepository.findUsersByEmails(emails);
    const results: InviteResult[] = [];

    for (const email of emails) {
      if (email === hostEmail) {
        results.push({ email, result: 'SELF', emailQueued: false });
        continue;
      }

      const invitation = await this.upsert(
        meeting,
        hostId,
        email,
        userIds.get(email) ?? null,
        message,
        existingByEmail.get(email),
      );

      if (!invitation) {
        results.push({ email, result: 'ALREADY_INVITED', emailQueued: false });
        continue;
      }

      const emailQueued = await this.mail.deliver(invitation, meeting, host);

      if (emailQueued) {
        await this.invitationsRepository.markSent(invitation._id);
      }

      results.push({ email, result: 'INVITED', emailQueued });
    }

    return { results };
  }

  async revoke(hostId: string, meetingId: string, invitationId: string) {
    await this.access.loadHostMeeting(hostId, meetingId);

    const revoked = await this.invitationsRepository.revoke(
      meetingId,
      invitationId,
    );

    if (revoked) {
      return toInvitationView(revoked);
    }

    const current = await this.invitationsRepository.findInMeeting(
      invitationId,
      meetingId,
    );

    if (!current) {
      throw new NotFoundException(InvitationMessages.NOT_FOUND);
    }

    return toInvitationView(current);
  }

  async resend(hostId: string, meetingId: string, invitationId: string) {
    const { meeting, host } = await this.loadForInviting(hostId, meetingId);

    const claimed = await this.invitationsRepository.claimResend(
      meetingId,
      invitationId,
      new Date(Date.now() - RESEND_COOLDOWN_MS),
    );

    if (!claimed) {
      throw await this.explainResendFailure(meetingId, invitationId);
    }

    if (!(await this.mail.deliver(claimed, meeting, host))) {
      await this.invitationsRepository.releaseResend(claimed._id);

      throw new ServiceUnavailableException(
        InvitationMessages.EMAIL_UNAVAILABLE,
      );
    }

    return toInvitationView(claimed);
  }

  private async loadForInviting(
    hostId: string,
    meetingId: string,
  ): Promise<{ meeting: Meeting; host: HostIdentity }> {
    const meeting = await this.access.loadHostMeeting(hostId, meetingId);

    if (
      meeting.status !== MEETING_STATUS.SCHEDULED &&
      meeting.status !== MEETING_STATUS.LIVE
    ) {
      throw new ConflictException(InvitationMessages.MEETING_NOT_ACTIVE);
    }

    const host = await this.invitationsRepository.findHost(hostId);

    if (!host?.emailVerifiedAt) {
      throw new ForbiddenException(InvitationMessages.HOST_EMAIL_NOT_VERIFIED);
    }

    return { meeting, host };
  }

  private async upsert(
    meeting: Meeting,
    hostId: string,
    email: string,
    userId: string | null,
    message: string | null,
    existing: Invitation | undefined,
  ): Promise<Invitation | null> {
    const scheduleNotifiedVersion = meeting.scheduleVersion ?? 0;

    if (existing) {
      return existing.status === INVITATION_STATUS.REVOKED
        ? this.invitationsRepository.reactivate(existing._id, meeting._id, {
            userId,
            message,
            scheduleNotifiedVersion,
          })
        : null;
    }

    return this.invitationsRepository.createIfAbsent({
      meetingId: meeting._id,
      invitedBy: hostId,
      email,
      userId,
      message,
      scheduleNotifiedVersion,
    });
  }

  private async explainResendFailure(
    meetingId: string,
    invitationId: string,
  ): Promise<HttpException> {
    const current = await this.invitationsRepository.findInMeeting(
      invitationId,
      meetingId,
    );

    if (!current) {
      return new NotFoundException(InvitationMessages.NOT_FOUND);
    }

    if (current.status !== INVITATION_STATUS.PENDING) {
      return new ConflictException(InvitationMessages.NOT_PENDING);
    }

    if (current.sendCount >= MAX_SENDS_PER_INVITATION) {
      return new ConflictException(InvitationMessages.RESEND_LIMIT);
    }

    return new ConflictException(InvitationMessages.RESEND_COOLDOWN);
  }
}
