import { Logger } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import type { ParticipantStatus } from '../../common/constants/participants.constant';
import { PARTICIPANT_STATUS } from '../../common/constants/participants.constant';
import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { ParticipantsService } from '../participants/participants.service';
import { JoinMeetingDto } from '../realtime/dtos/join-meeting.dto';
import { parsePayload } from '../realtime/parse-payload';
import { RealtimeSessionService } from '../realtime/realtime-session.service';
import {
  MAX_SOCKETS_PER_USER,
  REALTIME_NAMESPACE,
  isModerator,
  modRoom,
  userRoom,
} from '../realtime/realtime.constants';
import { RealtimeError } from '../realtime/realtime.errors';
import { WaitingActionDto } from './dtos/waiting-action.dto';
import {
  HEARTBEAT_MS,
  WAITING_ACTION_LIMIT,
  WAITING_JOIN_LIMIT,
  WAITING_LIST_LIMIT,
  waitRoom,
  waitUserRoom,
} from './waiting-room.constants';
import { WaitingRoomService } from './waiting-room.service';

interface WaitingSession {
  meetingId: string;
  userId: string;
  timer: NodeJS.Timeout;
}

@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class WaitingRoomGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly logger = new Logger(WaitingRoomGateway.name);
  private readonly sessions = new Map<string, WaitingSession>();

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly waiting: WaitingRoomService,
    private readonly participants: ParticipantsService,
    private readonly session: RealtimeSessionService,
    private readonly events: DomainEventsService,
  ) {}

  afterInit(server: Namespace) {
    this.events.listen(
      'participant.waiting.started',
      async ({ meetingId, userId, participantId }) => {
        server.to(modRoom(meetingId)).emit('waiting:requested', {
          participantId,
          userId,
          displayName:
            (await this.participants.getDisplayName(userId)) ?? 'Unknown',
          requestedAt: new Date().toISOString(),
        });
      },
    );

    this.events.listen(
      'participant.waiting.resolved',
      ({ meetingId, userId, participantId, outcome }) => {
        server
          .to(modRoom(meetingId))
          .emit('waiting:removed', { participantId, userId, reason: outcome });

        const room = waitUserRoom(meetingId, userId);

        if (outcome === 'ADMITTED') {
          server.in(room).emit('waiting:admitted', { meetingId });
        } else if (outcome === 'DENIED' || outcome === 'REMOVED') {
          server
            .in(room)
            .emit('waiting:denied', { meetingId, reason: outcome });
        } else {
          return;
        }

        server.in(room).socketsLeave([waitRoom(meetingId), room]);
      },
    );

    this.events.listen('meeting.closed', ({ meetingId }) => {
      const room = waitRoom(meetingId);

      server.in(room).emit('meeting:ended', { meetingId });
      server.in(room).disconnectSockets(false);
    });

    this.events.listen(
      'participant.role.changed',
      ({ meetingId, userId, role }) => {
        const room = userRoom(meetingId, userId);

        if (isModerator(role)) {
          server.in(room).socketsJoin(modRoom(meetingId));
        } else {
          server.in(room).socketsLeave(modRoom(meetingId));
        }

        server.in(room).emit('meeting:role', { meetingId, role });
      },
    );
  }

  @SubscribeMessage('waiting:join')
  join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(JoinMeetingDto, body);
      const meetingId = dto.meetingId.toLowerCase();
      const data = await this.session.ensureAuth(socket);

      await this.session.rateLimit(
        { userId: data.userId, meetingId },
        'waiting-join',
        WAITING_JOIN_LIMIT.limit,
        WAITING_JOIN_LIMIT.windowMs,
      );

      const entry = await this.waiting.enter(data.userId, meetingId);

      if (entry.status !== PARTICIPANT_STATUS.WAITING) {
        return { status: entry.status, participantId: entry.participantId };
      }

      const others = (
        await this.server
          .in(waitUserRoom(meetingId, data.userId))
          .fetchSockets()
      ).filter((other) => other.id !== socket.id);

      if (others.length >= MAX_SOCKETS_PER_USER) {
        throw new RealtimeError(
          'TOO_MANY_CONNECTIONS',
          'Too many open connections for this meeting',
        );
      }

      this.leaveWaiting(socket);
      await socket.join([
        waitRoom(meetingId),
        waitUserRoom(meetingId, data.userId),
      ]);
      this.startHeartbeat(socket, meetingId, data.userId);

      this.server.to(modRoom(meetingId)).emit('waiting:requested', {
        participantId: entry.participantId,
        userId: data.userId,
        displayName:
          (await this.participants.getDisplayName(data.userId)) ?? 'Unknown',
        requestedAt: new Date().toISOString(),
      });

      return { status: entry.status, participantId: entry.participantId };
    });
  }

  @SubscribeMessage('waiting:leave')
  leave(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      this.leaveWaiting(socket);

      return { left: true };
    });
  }

  @SubscribeMessage('waiting:list')
  list(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      const ctx = await this.session.context(socket);
      const result = await this.participants.list(
        ctx.userId,
        ctx.meetingId,
        { page: 1, limit: WAITING_LIST_LIMIT },
        PARTICIPANT_STATUS.WAITING,
      );

      return {
        waiting: result.items.map((item) => ({
          participantId: item.id,
          userId: item.userId,
          displayName: item.displayName,
          since: item.createdAt,
        })),
      };
    });
  }

  @SubscribeMessage('waiting:admit')
  admit(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(WaitingActionDto, body);
      const ctx = await this.moderatorContext(socket);
      const participant = await this.participants.admit(
        ctx.userId,
        ctx.meetingId,
        dto.participantId.toLowerCase(),
      );

      return { participantId: participant.id, status: participant.status };
    });
  }

  @SubscribeMessage('waiting:deny')
  deny(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(WaitingActionDto, body);
      const ctx = await this.moderatorContext(socket);
      const participant = await this.participants.deny(
        ctx.userId,
        ctx.meetingId,
        dto.participantId.toLowerCase(),
      );

      return { participantId: participant.id, status: participant.status };
    });
  }

  @SubscribeMessage('waiting:admit-all')
  admitAll(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      const ctx = await this.moderatorContext(socket);

      return this.participants.admitAll(ctx.userId, ctx.meetingId);
    });
  }

  handleDisconnect(socket: Socket) {
    const session = this.sessions.get(socket.id);

    if (!session) {
      return;
    }

    this.stopHeartbeat(socket.id);

    void this.server
      .in(waitUserRoom(session.meetingId, session.userId))
      .fetchSockets()
      .then((remaining) => {
        if (remaining.length === 0) {
          this.server.to(modRoom(session.meetingId)).emit('waiting:removed', {
            participantId: null,
            userId: session.userId,
            reason: 'DISCONNECTED',
          });
        }
      })
      .catch((err) =>
        this.logger.warn(`Disconnect cleanup failed: ${String(err)}`),
      );
  }

  private async moderatorContext(socket: Socket) {
    const ctx = await this.session.context(socket);

    await this.session.rateLimit(
      ctx,
      'waiting-action',
      WAITING_ACTION_LIMIT.limit,
      WAITING_ACTION_LIMIT.windowMs,
    );

    return ctx;
  }

  private startHeartbeat(socket: Socket, meetingId: string, userId: string) {
    const timer = setInterval(() => {
      void this.beat(socket, meetingId, userId);
    }, HEARTBEAT_MS);

    timer.unref();
    this.sessions.set(socket.id, { meetingId, userId, timer });
  }

  private stopHeartbeat(socketId: string): WaitingSession | undefined {
    const session = this.sessions.get(socketId);

    if (session) {
      clearInterval(session.timer);
      this.sessions.delete(socketId);
    }

    return session;
  }

  private leaveWaiting(socket: Socket) {
    const session = this.stopHeartbeat(socket.id);

    if (session) {
      void socket.leave(waitRoom(session.meetingId));
      void socket.leave(waitUserRoom(session.meetingId, session.userId));
    }
  }

  private async beat(socket: Socket, meetingId: string, userId: string) {
    try {
      await this.session.ensureAuth(socket);

      const { meetingLive, status } = await this.waiting.heartbeat(
        meetingId,
        userId,
      );

      if (!meetingLive) {
        socket.emit('meeting:ended', { meetingId });
      } else if (status === PARTICIPANT_STATUS.WAITING) {
        return;
      } else {
        socket.emit(...this.statusEvent(meetingId, status));
      }

      this.leaveWaiting(socket);
    } catch (error) {
      if (error instanceof RealtimeError) {
        this.leaveWaiting(socket);
        return;
      }

      this.logger.warn(`Waiting heartbeat failed: ${String(error)}`);
    }
  }

  private statusEvent(
    meetingId: string,
    status: ParticipantStatus | null,
  ): [string, Record<string, unknown>] {
    if (status === PARTICIPANT_STATUS.ADMITTED) {
      return ['waiting:admitted', { meetingId }];
    }

    if (
      status === PARTICIPANT_STATUS.DENIED ||
      status === PARTICIPANT_STATUS.REMOVED
    ) {
      return ['waiting:denied', { meetingId, reason: status }];
    }

    return ['waiting:status', { meetingId, status }];
  }
}
