import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { ParticipantMessages } from '../../../common/constants/messages.constant';
import type {
  ParticipantRole,
  ParticipantStatus,
} from '../../../common/constants/participants.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../../common/constants/participants.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';
import { MeetingsService } from '../../meetings/meetings.service';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import {
  MAX_CO_HOSTS,
  WAITING_FRESH_MS,
} from '../helpers/participants.constants';
import { toParticipantView } from '../helpers/participants.utils';
import { ParticipantsRepository } from '../participants.repository';
import type { Participant } from '../schemas/participant.schema';

type ModeratorRole =
  typeof PARTICIPANT_ROLE.HOST | typeof PARTICIPANT_ROLE.CO_HOST;

@Injectable()
export class ParticipantsModerationService {
  private readonly logger = new Logger(ParticipantsModerationService.name);

  constructor(
    private readonly participantsRepository: ParticipantsRepository,
    private readonly meetingsService: MeetingsService,
    private readonly livekit: LivekitService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async list(
    actorId: string,
    meetingId: string,
    pagination: PaginationParams,
    status?: ParticipantStatus,
  ) {
    const meeting = await this.loadMeeting(meetingId);
    await this.actorRole(meeting, actorId);

    const freshSince = new Date(Date.now() - WAITING_FRESH_MS);
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.participantsRepository.findMany(
        meetingId,
        status,
        freshSince,
        skip,
        take,
      ),
      this.participantsRepository.countMany(meetingId, status, freshSince),
    ]);

    const names = await this.participantsRepository.findUserNames(
      items.map((item) => item.userId),
    );

    return buildPaginatedResult(
      items.map((item) => toParticipantView(item, names)),
      total,
      pagination,
    );
  }

  async moderators(actorId: string, meetingId: string) {
    const meeting = await this.loadMeeting(meetingId);

    if (meeting.hostId !== actorId) {
      const actor = await this.participantsRepository.find(meetingId, actorId);

      if (actor?.status !== PARTICIPANT_STATUS.ADMITTED) {
        throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
      }
    }

    const items = await this.participantsRepository.findModerators(meetingId);
    const names = await this.participantsRepository.findUserNames(
      items.map((item) => item.userId),
    );

    return items.map((item) => ({
      userId: item.userId,
      displayName: names.get(item.userId) ?? 'Unknown',
      role: item.role,
    }));
  }

  async admit(actorId: string, meetingId: string, participantId: string) {
    const meeting = await this.loadLiveMeeting(meetingId);
    await this.actorRole(meeting, actorId);

    const admitted = await this.participantsRepository.transition(
      { _id: participantId, meetingId },
      [
        PARTICIPANT_STATUS.WAITING,
        PARTICIPANT_STATUS.DENIED,
        PARTICIPANT_STATUS.REMOVED,
      ],
      {
        status: PARTICIPANT_STATUS.ADMITTED,
        admittedAt: new Date(),
        admittedBy: actorId,
        leftAt: null,
        blockedAt: null,
        blockedBy: null,
      },
    );

    if (admitted) {
      await this.activity.record({
        action: ACTIVITY_ACTION.PARTICIPANT_ADMITTED,
        actorId,
        targetUserId: admitted.userId,
        meetingId,
        entityId: admitted._id,
      });

      this.events.emit({
        type: 'participant.waiting.resolved',
        meetingId,
        userId: admitted.userId,
        participantId: admitted._id,
        outcome: 'ADMITTED',
      });

      return this.view(admitted);
    }

    const current = await this.requireTarget(participantId, meetingId);

    if (current.status === PARTICIPANT_STATUS.ADMITTED) {
      return this.view(current);
    }

    throw new ConflictException(ParticipantMessages.INVALID_STATUS);
  }

  async admitAll(actorId: string, meetingId: string) {
    const meeting = await this.loadLiveMeeting(meetingId);
    await this.actorRole(meeting, actorId);

    const admitted = await this.participantsRepository.admitAllWaiting(
      meetingId,
      new Date(Date.now() - WAITING_FRESH_MS),
      actorId,
    );

    for (const participant of admitted) {
      this.events.emit({
        type: 'participant.waiting.resolved',
        meetingId,
        userId: participant.userId,
        participantId: participant.id,
        outcome: 'ADMITTED',
      });
    }

    if (admitted.length > 0) {
      await this.activity.record({
        action: ACTIVITY_ACTION.PARTICIPANTS_ADMITTED_ALL,
        actorId,
        meetingId,
        metadata: { count: admitted.length },
      });
    }

    return { admitted: admitted.length };
  }

  async deny(actorId: string, meetingId: string, participantId: string) {
    const meeting = await this.loadLiveMeeting(meetingId);
    await this.actorRole(meeting, actorId);

    const denied = await this.participantsRepository.transition(
      { _id: participantId, meetingId },
      [PARTICIPANT_STATUS.WAITING],
      {
        status: PARTICIPANT_STATUS.DENIED,
        blockedAt: new Date(),
        blockedBy: actorId,
      },
    );

    if (denied) {
      await this.activity.record({
        action: ACTIVITY_ACTION.PARTICIPANT_DENIED,
        actorId,
        targetUserId: denied.userId,
        meetingId,
        entityId: denied._id,
      });

      this.events.emit({
        type: 'participant.access.revoked',
        meetingId,
        userId: denied.userId,
      });

      this.events.emit({
        type: 'participant.waiting.resolved',
        meetingId,
        userId: denied.userId,
        participantId: denied._id,
        outcome: 'DENIED',
      });

      return this.view(denied);
    }

    const current = await this.requireTarget(participantId, meetingId);

    if (current.status === PARTICIPANT_STATUS.DENIED) {
      return this.view(current);
    }

    throw new ConflictException(ParticipantMessages.INVALID_STATUS);
  }

  async remove(actorId: string, meetingId: string, participantId: string) {
    const meeting = await this.loadLiveMeeting(meetingId);
    const actorRole = await this.actorRole(meeting, actorId);
    const target = await this.requireTarget(participantId, meetingId);

    if (target.userId === actorId) {
      throw new ForbiddenException(ParticipantMessages.CANNOT_REMOVE_SELF);
    }

    if (
      target.role === PARTICIPANT_ROLE.HOST ||
      target.userId === meeting.hostId
    ) {
      throw new ForbiddenException(ParticipantMessages.CANNOT_REMOVE_HOST);
    }

    if (
      actorRole === PARTICIPANT_ROLE.CO_HOST &&
      target.role === PARTICIPANT_ROLE.CO_HOST
    ) {
      throw new ForbiddenException(ParticipantMessages.CANNOT_REMOVE_PEER);
    }

    let removed = target;

    if (
      target.status !== PARTICIPANT_STATUS.REMOVED &&
      target.status !== PARTICIPANT_STATUS.DENIED
    ) {
      const updated = await this.participantsRepository.transition(
        {
          _id: target._id,
          meetingId,
          role:
            actorRole === PARTICIPANT_ROLE.HOST
              ? { $ne: PARTICIPANT_ROLE.HOST }
              : PARTICIPANT_ROLE.PARTICIPANT,
        },
        [
          PARTICIPANT_STATUS.ADMITTED,
          PARTICIPANT_STATUS.WAITING,
          PARTICIPANT_STATUS.LEFT,
        ],
        {
          status: PARTICIPANT_STATUS.REMOVED,
          role: PARTICIPANT_ROLE.PARTICIPANT,
          blockedAt: new Date(),
          blockedBy: actorId,
        },
      );

      if (!updated) {
        throw new ConflictException(ParticipantMessages.STATE_CHANGED);
      }

      removed = updated;

      await this.activity.record({
        action: ACTIVITY_ACTION.PARTICIPANT_REMOVED,
        actorId,
        targetUserId: target.userId,
        meetingId,
        entityId: target._id,
        metadata: {
          previousStatus: target.status,
          previousRole: target.role,
        },
      });
    }

    this.events.emit({
      type: 'participant.access.revoked',
      meetingId,
      userId: target.userId,
    });

    this.events.emit({
      type: 'participant.waiting.resolved',
      meetingId,
      userId: target.userId,
      participantId: target._id,
      outcome: 'REMOVED',
    });

    try {
      await this.livekit.removeParticipant(meetingId, target.userId);
    } catch (err) {
      this.logger.error(
        `Failed to disconnect ${target.userId} from ${meetingId}`,
        err,
      );

      throw new ServiceUnavailableException(
        ParticipantMessages.DISCONNECT_FAILED,
      );
    }

    return this.view(removed);
  }

  async setRole(
    actorId: string,
    meetingId: string,
    participantId: string,
    role: ParticipantRole,
  ) {
    const meeting = await this.loadLiveMeeting(meetingId);

    if (meeting.hostId !== actorId) {
      throw new ForbiddenException(ParticipantMessages.HOST_ONLY);
    }

    const target = await this.requireTarget(participantId, meetingId);

    if (
      target.role === PARTICIPANT_ROLE.HOST ||
      target.userId === meeting.hostId
    ) {
      throw new ForbiddenException(ParticipantMessages.INVALID_ROLE_CHANGE);
    }

    if (target.status !== PARTICIPANT_STATUS.ADMITTED) {
      throw new ConflictException(ParticipantMessages.INVALID_STATUS);
    }

    if (target.role === role) {
      return this.view(target);
    }

    if (
      role === PARTICIPANT_ROLE.CO_HOST &&
      (await this.participantsRepository.countCoHosts(meetingId)) >=
        MAX_CO_HOSTS
    ) {
      throw new ConflictException(ParticipantMessages.TOO_MANY_CO_HOSTS);
    }

    const updated = await this.participantsRepository.transition(
      { _id: participantId, meetingId, role: { $ne: PARTICIPANT_ROLE.HOST } },
      [PARTICIPANT_STATUS.ADMITTED],
      { role },
    );

    if (!updated) {
      throw new ConflictException(ParticipantMessages.STATE_CHANGED);
    }

    this.events.emit({
      type: 'participant.role.changed',
      meetingId,
      userId: updated.userId,
      role: updated.role,
    });

    await this.activity.record({
      action: ACTIVITY_ACTION.PARTICIPANT_ROLE_CHANGED,
      actorId,
      targetUserId: updated.userId,
      meetingId,
      entityId: updated._id,
      metadata: { from: target.role, to: updated.role },
    });

    return this.view(updated);
  }

  private async loadMeeting(meetingId: string): Promise<Meeting> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
    }

    return meeting;
  }

  private async loadLiveMeeting(meetingId: string): Promise<Meeting> {
    const meeting = await this.loadMeeting(meetingId);

    if (meeting.status !== MEETING_STATUS.LIVE) {
      throw new ConflictException(ParticipantMessages.NOT_LIVE);
    }

    return meeting;
  }

  private async actorRole(
    meeting: Meeting,
    actorId: string,
  ): Promise<ModeratorRole> {
    if (meeting.hostId === actorId) {
      return PARTICIPANT_ROLE.HOST;
    }

    const actor = await this.participantsRepository.find(meeting._id, actorId);

    if (!actor) {
      throw new NotFoundException(ParticipantMessages.MEETING_NOT_FOUND);
    }

    if (
      actor.status === PARTICIPANT_STATUS.ADMITTED &&
      actor.role === PARTICIPANT_ROLE.CO_HOST
    ) {
      return PARTICIPANT_ROLE.CO_HOST;
    }

    throw new ForbiddenException(ParticipantMessages.NOT_MODERATOR);
  }

  private async requireTarget(
    participantId: string,
    meetingId: string,
  ): Promise<Participant> {
    const target = await this.participantsRepository.findInMeeting(
      participantId,
      meetingId,
    );

    if (!target) {
      throw new NotFoundException(ParticipantMessages.NOT_FOUND);
    }

    return target;
  }

  private async view(participant: Participant) {
    const names = await this.participantsRepository.findUserNames([
      participant.userId,
    ]);

    return toParticipantView(participant, names);
  }
}
