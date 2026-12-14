import { Injectable } from '@nestjs/common';
import {
  PARTICIPANT_STATUS,
  type ParticipantRole,
  type ParticipantStatus,
} from '../../common/constants/participants.constant';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { ParticipantsRepository } from './participants.repository';
import { ParticipantsAccountService } from './services/participants-account.service';
import { ParticipantsJoinService } from './services/participants-join.service';
import { ParticipantsModerationService } from './services/participants-moderation.service';

@Injectable()
export class ParticipantsService {
  constructor(
    private readonly joining: ParticipantsJoinService,
    private readonly moderation: ParticipantsModerationService,
    private readonly participantsRepository: ParticipantsRepository,
    private readonly events: DomainEventsService,
    private readonly account: ParticipantsAccountService,
  ) {}

  join(userId: string, code: string) {
    return this.joining.join(userId, code);
  }

  getToken(userId: string, meetingId: string) {
    return this.joining.getToken(userId, meetingId);
  }

  me(userId: string, meetingId: string) {
    return this.joining.me(userId, meetingId);
  }

  leave(userId: string, meetingId: string) {
    return this.joining.leave(userId, meetingId);
  }

  moderators(userId: string, meetingId: string) {
    return this.moderation.moderators(userId, meetingId);
  }

  list(
    actorId: string,
    meetingId: string,
    pagination: PaginationParams,
    status?: ParticipantStatus,
  ) {
    return this.moderation.list(actorId, meetingId, pagination, status);
  }

  admit(actorId: string, meetingId: string, participantId: string) {
    return this.moderation.admit(actorId, meetingId, participantId);
  }

  admitAll(actorId: string, meetingId: string) {
    return this.moderation.admitAll(actorId, meetingId);
  }

  deny(actorId: string, meetingId: string, participantId: string) {
    return this.moderation.deny(actorId, meetingId, participantId);
  }

  remove(actorId: string, meetingId: string, participantId: string) {
    return this.moderation.remove(actorId, meetingId, participantId);
  }

  setRole(
    actorId: string,
    meetingId: string,
    participantId: string,
    role: ParticipantRole,
  ) {
    return this.moderation.setRole(actorId, meetingId, participantId, role);
  }

  findEntry(meetingId: string, userId: string) {
    return this.participantsRepository.find(meetingId, userId);
  }

  recordConnected(meetingId: string, userId: string, at: Date) {
    return this.participantsRepository.markConnected(meetingId, userId, at);
  }

  recordDisconnected(meetingId: string, userId: string, at: Date) {
    return this.participantsRepository.markDisconnected(meetingId, userId, at);
  }

  async closeMeeting(meetingId: string, at: Date) {
    await this.participantsRepository.closeMeeting(meetingId, at);
    this.events.emit({ type: 'meeting.closed', meetingId });
  }

  async getDisplayName(userId: string): Promise<string | null> {
    const user = await this.participantsRepository.findUserName(userId);
    return user ? `${user.firstName} ${user.lastName}` : null;
  }

  findMeetingIdsWithOpenState(meetingIds: string[]) {
    return this.participantsRepository.findMeetingIdsWithOpenState(meetingIds);
  }

  async heartbeatWaiting(meetingId: string, userId: string) {
    const entry = await this.participantsRepository.find(meetingId, userId);

    if (entry?.status === PARTICIPANT_STATUS.WAITING) {
      await this.participantsRepository.touchSeen(entry._id);
    }

    return entry;
  }

  releaseUser(userId: string) {
    return this.account.releaseUser(userId);
  }
}
