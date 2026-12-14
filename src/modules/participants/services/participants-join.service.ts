import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { ParticipantMessages } from '../../../common/constants/messages.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../../common/constants/participants.constant';

import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';

import { InvitationsService } from '../../invitations/invitations.service';
import { MeetingsService } from '../../meetings/meetings.service';
import type { Meeting } from '../../meetings/schemas/meeting.schema';

import {
  MAX_WAITING_PER_MEETING,
  TOUCH_INTERVAL_MS,
  WAITING_FRESH_MS,
} from '../helpers/participants.constants';

import type {
  JoinResult,
  MyParticipantStatus,
} from '../helpers/participants.types';

import { toSettingsView } from '../helpers/participants.utils';
import { ParticipantsRepository } from '../participants.repository';
import type { Participant } from '../schemas/participant.schema';

@Injectable()
export class ParticipantsJoinService {
  private readonly logger = new Logger(ParticipantsJoinService.name);

  constructor(
    private readonly participantsRepository: ParticipantsRepository,
    private readonly meetingsService: MeetingsService,
    private readonly livekit: LivekitService,
    private readonly invitationsService: InvitationsService,
    private readonly events: DomainEventsService,
  ) {}

  async join(userId: string, code: string): Promise<JoinResult> {
    const meeting = await this.meetingsService.findRecordByCode(code);

    if (!meeting) {
      throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
    }

    this.assertLive(meeting);

    const displayName = await this.displayName(userId);
    const isHost = meeting.hostId === userId;
    const participant = await this.enter(meeting, userId, isHost);

    return this.respond(meeting, participant, displayName);
  }

  async getToken(userId: string, meetingId: string): Promise<JoinResult> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
    }

    this.assertLive(meeting);

    const participant = await this.participantsRepository.find(
      meeting._id,
      userId,
    );

    if (
      participant?.status === PARTICIPANT_STATUS.DENIED ||
      participant?.status === PARTICIPANT_STATUS.REMOVED
    ) {
      throw new ForbiddenException(ParticipantMessages.BLOCKED);
    }

    if (participant?.status !== PARTICIPANT_STATUS.ADMITTED) {
      throw new ForbiddenException(ParticipantMessages.NOT_ADMITTED);
    }

    return this.respond(meeting, participant, await this.displayName(userId));
  }

  async me(userId: string, meetingId: string): Promise<MyParticipantStatus> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
    }

    const participant = await this.participantsRepository.find(
      meeting._id,
      userId,
    );

    if (!participant) {
      throw new NotFoundException(ParticipantMessages.NOT_FOUND);
    }

    if (participant.status === PARTICIPANT_STATUS.WAITING) {
      await this.touchIfStale(participant);
    }

    return {
      participantId: participant._id,
      status: participant.status,
      role: participant.role,
      meetingStatus: meeting.status,
    };
  }

  async leave(userId: string, meetingId: string): Promise<string> {
    const left = await this.participantsRepository.transition(
      { meetingId, userId },
      [PARTICIPANT_STATUS.WAITING, PARTICIPANT_STATUS.ADMITTED],
      { status: PARTICIPANT_STATUS.LEFT, leftAt: new Date() },
    );

    if (left) {
      this.events.emit({
        type: 'participant.access.revoked',
        meetingId,
        userId,
      });

      if (left.admittedAt === null) {
        this.events.emit({
          type: 'participant.waiting.resolved',
          meetingId,
          userId,
          participantId: left._id,
          outcome: 'LEFT',
        });
      }
    } else {
      const existing = await this.participantsRepository.find(
        meetingId,
        userId,
      );

      if (!existing) {
        throw new NotFoundException(ParticipantMessages.NOT_FOUND);
      }
    }

    return ParticipantMessages.LEFT;
  }

  private async enter(
    meeting: Meeting,
    userId: string,
    isHost: boolean,
  ): Promise<Participant> {
    const existing = await this.participantsRepository.find(
      meeting._id,
      userId,
    );

    if (existing) {
      return this.reenter(meeting, existing, isHost);
    }

    const { admitted, invited } = await this.admissionAtEntry(
      meeting,
      userId,
      isHost,
    );

    if (!admitted) {
      await this.assertWaitingCapacity(meeting._id);
    }

    const now = new Date();

    const created = await this.participantsRepository.createIfAbsent({
      meetingId: meeting._id,
      userId,
      role: isHost ? PARTICIPANT_ROLE.HOST : PARTICIPANT_ROLE.PARTICIPANT,
      status: admitted
        ? PARTICIPANT_STATUS.ADMITTED
        : PARTICIPANT_STATUS.WAITING,
      admittedAt: admitted ? now : null,
      admittedBy: null,
      lastSeenAt: admitted ? null : now,
    });

    if (created) {
      if (created.status === PARTICIPANT_STATUS.WAITING) {
        this.events.emit({
          type: 'participant.waiting.started',
          meetingId: meeting._id,
          userId,
          participantId: created._id,
        });
      }

      if (invited) {
        await this.invitationsService.markAccepted(meeting._id, userId);
      }

      return created;
    }

    const raced = await this.participantsRepository.find(meeting._id, userId);

    if (!raced) {
      throw new ConflictException(ParticipantMessages.STATE_CHANGED);
    }

    return this.reenter(meeting, raced, isHost);
  }

  private async admissionAtEntry(
    meeting: Meeting,
    userId: string,
    isHost: boolean,
  ): Promise<{ admitted: boolean; invited: boolean }> {
    if (isHost || !meeting.settings.waitingRoomEnabled) {
      return { admitted: true, invited: false };
    }

    const invited = await this.invitationsService.isInvited(
      meeting._id,
      userId,
    );

    return { admitted: invited, invited };
  }

  private async reenter(
    meeting: Meeting,
    participant: Participant,
    isHost: boolean,
  ): Promise<Participant> {
    switch (participant.status) {
      case PARTICIPANT_STATUS.DENIED:
      case PARTICIPANT_STATUS.REMOVED:
        throw new ForbiddenException(ParticipantMessages.BLOCKED);

      case PARTICIPANT_STATUS.ADMITTED:
        return participant;

      case PARTICIPANT_STATUS.WAITING:
        await this.touchIfStale(participant);
        return participant;

      case PARTICIPANT_STATUS.LEFT: {
        let admitted =
          isHost ||
          participant.admittedAt !== null ||
          !meeting.settings.waitingRoomEnabled;
        let invited = false;

        if (!admitted) {
          invited = await this.invitationsService.isInvited(
            meeting._id,
            participant.userId,
          );
          admitted = invited;
        }

        const now = new Date();

        if (!admitted) {
          await this.assertWaitingCapacity(meeting._id);
        }

        const updated = await this.participantsRepository.transition(
          { _id: participant._id, meetingId: meeting._id },
          [PARTICIPANT_STATUS.LEFT],
          admitted
            ? {
                status: PARTICIPANT_STATUS.ADMITTED,
                admittedAt: participant.admittedAt ?? now,
                leftAt: null,
              }
            : {
                status: PARTICIPANT_STATUS.WAITING,
                lastSeenAt: now,
                leftAt: null,
              },
        );

        if (updated) {
          if (updated.status === PARTICIPANT_STATUS.WAITING) {
            this.events.emit({
              type: 'participant.waiting.started',
              meetingId: meeting._id,
              userId: participant.userId,
              participantId: updated._id,
            });
          }

          if (invited) {
            await this.invitationsService.markAccepted(
              meeting._id,
              participant.userId,
            );
          }

          return updated;
        }

        const current = await this.participantsRepository.find(
          meeting._id,
          participant.userId,
        );

        if (
          current?.status === PARTICIPANT_STATUS.ADMITTED ||
          current?.status === PARTICIPANT_STATUS.WAITING
        ) {
          return current;
        }

        if (
          current?.status === PARTICIPANT_STATUS.DENIED ||
          current?.status === PARTICIPANT_STATUS.REMOVED
        ) {
          throw new ForbiddenException(ParticipantMessages.BLOCKED);
        }

        throw new ConflictException(ParticipantMessages.STATE_CHANGED);
      }
    }
  }

  private async respond(
    meeting: Meeting,
    participant: Participant,
    displayName: string,
  ): Promise<JoinResult> {
    const result: JoinResult = {
      participantId: participant._id,
      meetingId: meeting._id,
      status: participant.status,
      role: participant.role,
      displayName,
      settings: toSettingsView(meeting),
      connection: null,
    };

    if (participant.status !== PARTICIPANT_STATUS.ADMITTED) {
      return result;
    }

    try {
      const { token, ttlSeconds, url } = await this.livekit.createAccessToken({
        room: meeting._id,
        identity: participant.userId,
        name: displayName,
      });

      return {
        ...result,
        connection: { url, token, expiresInSeconds: ttlSeconds },
      };
    } catch (err) {
      this.logger.error(
        `Failed to issue token for meeting ${meeting._id}`,
        err,
      );

      throw new ServiceUnavailableException(
        ParticipantMessages.MEDIA_UNAVAILABLE,
      );
    }
  }

  private assertLive(meeting: Meeting): void {
    if (meeting.status === MEETING_STATUS.LIVE) {
      return;
    }

    if (meeting.status === MEETING_STATUS.SCHEDULED) {
      throw new ConflictException(ParticipantMessages.NOT_STARTED);
    }

    throw new GoneException(ParticipantMessages.ENDED);
  }

  private async assertWaitingCapacity(meetingId: string): Promise<void> {
    const waiting = await this.participantsRepository.countFreshWaiting(
      meetingId,
      new Date(Date.now() - WAITING_FRESH_MS),
    );

    if (waiting >= MAX_WAITING_PER_MEETING) {
      throw new ConflictException(ParticipantMessages.WAITING_FULL);
    }
  }

  private async displayName(userId: string): Promise<string> {
    const user = await this.participantsRepository.findUserName(userId);

    if (!user) {
      throw new NotFoundException(ParticipantMessages.USER_NOT_FOUND);
    }

    return `${user.firstName} ${user.lastName}`;
  }

  private async touchIfStale(participant: Participant): Promise<void> {
    if (
      participant.lastSeenAt &&
      Date.now() - participant.lastSeenAt.getTime() < TOUCH_INTERVAL_MS
    ) {
      return;
    }

    try {
      await this.participantsRepository.touchSeen(participant._id);
    } catch (err) {
      this.logger.warn(`Failed to update heartbeat of ${participant._id}`);
    }
  }
}
