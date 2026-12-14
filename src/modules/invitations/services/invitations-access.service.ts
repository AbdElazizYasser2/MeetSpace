import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { InvitationStatus } from '../../../common/constants/invitations.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { InvitationMessages } from '../../../common/constants/messages.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { MeetingsService } from '../../meetings/meetings.service';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import { MINE_SCAN_LIMIT } from '../helpers/invitations.constants';
import { toInvitationView } from '../helpers/invitations.utils';
import { InvitationsRepository } from '../invitations.repository';

@Injectable()
export class InvitationsAccessService {
  private readonly logger = new Logger(InvitationsAccessService.name);

  constructor(
    private readonly invitationsRepository: InvitationsRepository,
    private readonly meetingsService: MeetingsService,
  ) {}

  async loadHostMeeting(hostId: string, meetingId: string): Promise<Meeting> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting || meeting.hostId !== hostId) {
      throw new NotFoundException(InvitationMessages.MEETING_NOT_FOUND);
    }

    return meeting;
  }

  async listForMeeting(
    hostId: string,
    meetingId: string,
    pagination: PaginationParams,
    status?: InvitationStatus,
  ) {
    await this.loadHostMeeting(hostId, meetingId);

    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.invitationsRepository.findMany(meetingId, status, skip, take),
      this.invitationsRepository.countMany(meetingId, status),
    ]);

    return buildPaginatedResult(items.map(toInvitationView), total, pagination);
  }

  async isInvited(meetingId: string, userId: string): Promise<boolean> {
    const identity = await this.invitationsRepository.findUserIdentity(userId);

    if (!identity) {
      return false;
    }

    return this.invitationsRepository.existsActiveFor(
      meetingId,
      userId,
      identity.emailVerifiedAt ? identity.email : null,
    );
  }

  async markAccepted(meetingId: string, userId: string): Promise<void> {
    try {
      const identity =
        await this.invitationsRepository.findUserIdentity(userId);

      if (!identity) {
        return;
      }

      await this.invitationsRepository.markAccepted(
        meetingId,
        userId,
        identity.emailVerifiedAt ? identity.email : null,
      );
    } catch (err) {
      this.logger.warn(`Failed to mark invitation accepted for ${userId}`);
    }
  }

  async listMine(userId: string) {
    const identity = await this.invitationsRepository.findUserIdentity(userId);

    if (!identity) {
      return [];
    }

    const candidates = await this.invitationsRepository.findMineCandidates(
      userId,
      identity.emailVerifiedAt ? identity.email : null,
      MINE_SCAN_LIMIT,
    );

    if (candidates.length === 0) {
      return [];
    }

    const meetings = await this.meetingsService.findRecordsByIds(
      candidates.map((candidate) => candidate.meetingId),
    );
    const meetingsById = new Map(
      meetings.map((meeting) => [meeting._id, meeting]),
    );

    const upcoming = candidates.flatMap((invitation) => {
      const meeting = meetingsById.get(invitation.meetingId);

      return meeting &&
        (meeting.status === MEETING_STATUS.SCHEDULED ||
          meeting.status === MEETING_STATUS.LIVE)
        ? [{ invitation, meeting }]
        : [];
    });

    const hostNames = await this.invitationsRepository.findUserNames([
      ...new Set(upcoming.map(({ meeting }) => meeting.hostId)),
    ]);

    return upcoming
      .sort((a, b) => {
        const aLive = a.meeting.status === MEETING_STATUS.LIVE ? 0 : 1;
        const bLive = b.meeting.status === MEETING_STATUS.LIVE ? 0 : 1;

        if (aLive !== bLive) {
          return aLive - bLive;
        }

        const aStart = a.meeting.scheduledStartAt?.getTime() ?? Infinity;
        const bStart = b.meeting.scheduledStartAt?.getTime() ?? Infinity;

        return aStart - bStart;
      })
      .map(({ invitation, meeting }) => ({
        invitationId: invitation._id,
        invitedAt: invitation.createdAt,
        message: invitation.message,
        meeting: {
          id: meeting._id,
          code: meeting.code,
          title: meeting.title,
          status: meeting.status,
          scheduledStartAt: meeting.scheduledStartAt,
          scheduledEndAt: meeting.scheduledEndAt,
          hostName: hostNames.get(meeting.hostId) ?? 'Unknown',
        },
      }));
  }
}
