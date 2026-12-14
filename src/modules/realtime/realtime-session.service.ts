import { Injectable, Logger } from '@nestjs/common';
import type { Socket } from 'socket.io';

import { PARTICIPANT_ROLE } from '../../common/constants/participants.constant';
import { RealtimeRedisService } from '../../infrastructure/realtime/realtime-redis.service';

import { RealtimeAccessService } from './realtime-access.service';
import { RealtimeAuthService } from './realtime-auth.service';

import {
  AUTH_RECHECK_MS,
  MEMBER_RECHECK_MS,
  isModerator,
  meetingRoom,
  modRoom,
  userRoom,
} from './realtime.constants';

import { RealtimeError, toAckError } from './realtime.errors';
import type { Ack, RealtimeContext, SocketData } from './realtime.types';

@Injectable()
export class RealtimeSessionService {
  private readonly logger = new Logger(RealtimeSessionService.name);

  constructor(
    private readonly auth: RealtimeAuthService,
    private readonly access: RealtimeAccessService,
    private readonly redis: RealtimeRedisService,
  ) {}

  async run<T>(handler: () => Promise<T>): Promise<Ack<T>> {
    try {
      return { ok: true, data: await handler() };
    } catch (error) {
      return { ok: false, error: toAckError(error, this.logger) };
    }
  }

  async ensureAuth(socket: Socket): Promise<SocketData> {
    const data = socket.data as SocketData;
    const now = Date.now();

    if (now - data.authCheckedAt > AUTH_RECHECK_MS) {
      if (
        !(await this.auth.stillValid(data.userId, data.token, data.issuedAt))
      ) {
        socket.disconnect(true);

        throw new RealtimeError('UNAUTHORIZED', 'Session is no longer valid');
      }

      data.authCheckedAt = now;
    }

    return data;
  }

  async context(socket: Socket): Promise<RealtimeContext> {
    const data = await this.ensureAuth(socket);

    if (!data.meetingId) {
      throw new RealtimeError('NOT_IN_MEETING', 'Join a meeting first');
    }

    const now = Date.now();

    if (
      !data.memberCheckedAt ||
      now - data.memberCheckedAt > MEMBER_RECHECK_MS
    ) {
      try {
        const { meeting, participant } = await this.access.assertMember(
          data.userId,
          data.meetingId,
        );

        data.role = participant.role;
        data.chatEnabled = meeting.settings.chatEnabled;
        data.memberCheckedAt = now;

        if (isModerator(participant.role)) {
          await socket.join(modRoom(data.meetingId));
        } else {
          await socket.leave(modRoom(data.meetingId));
        }
      } catch (error) {
        this.leaveMeeting(socket);
        throw error;
      }
    }

    return {
      userId: data.userId,
      meetingId: data.meetingId,
      displayName: data.displayName ?? 'Unknown',
      role: data.role ?? PARTICIPANT_ROLE.PARTICIPANT,
      chatEnabled: data.chatEnabled ?? true,
    };
  }

  leaveMeeting(socket: Socket): void {
    const data = socket.data as SocketData;

    if (data.meetingId) {
      void socket.leave(meetingRoom(data.meetingId));
      void socket.leave(userRoom(data.meetingId, data.userId));
      void socket.leave(modRoom(data.meetingId));
    }

    data.meetingId = undefined;
    data.role = undefined;
    data.chatEnabled = undefined;
    data.memberCheckedAt = undefined;
  }

  async rateLimit(
    ctx: { userId: string; meetingId: string },
    bucket: string,
    limit: number,
    windowMs: number,
  ): Promise<void> {
    const allowed = await this.redis.hit(
      `${bucket}:${ctx.meetingId}:${ctx.userId}`,
      limit,
      windowMs,
    );

    if (!allowed) {
      throw new RealtimeError('RATE_LIMITED', 'Too many requests, slow down');
    }
  }
}
