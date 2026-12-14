import { Logger } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';

import type { Namespace, Socket } from 'socket.io';

import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { ParticipantsService } from '../participants/participants.service';
import { RecordingsService } from '../recordings/recordings.service';

import { JoinMeetingDto } from './dtos/join-meeting.dto';
import { parsePayload } from './parse-payload';
import { RealtimeAccessService } from './realtime-access.service';
import { RealtimeAuthService } from './realtime-auth.service';
import { RealtimeSessionService } from './realtime-session.service';

import {
  JOIN_LIMIT,
  MAX_SOCKETS_PER_USER,
  REALTIME_NAMESPACE,
  isModerator,
  meetingRoom,
  modRoom,
  userRoom,
} from './realtime.constants';

import { RealtimeError } from './realtime.errors';
import type { SocketData } from './realtime.types';

@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly auth: RealtimeAuthService,
    private readonly access: RealtimeAccessService,
    private readonly session: RealtimeSessionService,
    private readonly participants: ParticipantsService,
    private readonly events: DomainEventsService,
    private readonly recordings: RecordingsService,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      void this.authenticate(socket)
        .then(() => next())
        .catch(() => next(new Error('unauthorized')));
    });

    this.events.listen(
      'participant.access.revoked',
      ({ meetingId, userId }) => {
        server.in(userRoom(meetingId, userId)).disconnectSockets(true);
      },
    );

    this.events.listen('meeting.closed', ({ meetingId }) => {
      const room = meetingRoom(meetingId);

      server.in(room).emit('meeting:ended', { meetingId });
      server.in(room).disconnectSockets(false);
    });

    this.events.listen(
      'meeting.settings.changed',
      ({ meetingId, chatEnabled, waitingRoomEnabled, recordingAllowed }) => {
        server.in(meetingRoom(meetingId)).emit('meeting:settings', {
          meetingId,
          chatEnabled,
          waitingRoomEnabled,
          recordingAllowed,
        });
      },
    );

    this.events.listen(
      'recording.state.changed',
      ({ meetingId, recording, status }) => {
        server.in(meetingRoom(meetingId)).emit('recording:state', {
          meetingId,
          recording,
          status,
        });
      },
    );
  }

  @SubscribeMessage('meeting:join')
  join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(JoinMeetingDto, body);
      const meetingId = dto.meetingId.toLowerCase();

      const data = await this.session.ensureAuth(socket);

      await this.session.rateLimit(
        { userId: data.userId, meetingId },
        'join',
        JOIN_LIMIT.limit,
        JOIN_LIMIT.windowMs,
      );

      const { meeting, participant } = await this.access.assertMember(
        data.userId,
        meetingId,
      );

      const others = (
        await this.server.in(userRoom(meetingId, data.userId)).fetchSockets()
      ).filter((other) => other.id !== socket.id);

      if (others.length >= MAX_SOCKETS_PER_USER) {
        throw new RealtimeError(
          'TOO_MANY_CONNECTIONS',
          'Too many open connections for this meeting',
        );
      }

      const displayName =
        (await this.participants.getDisplayName(data.userId)) ?? 'Unknown';

      if (data.meetingId && data.meetingId !== meetingId) {
        this.session.leaveMeeting(socket);
      }

      await socket.join([
        meetingRoom(meetingId),
        userRoom(meetingId, data.userId),
        ...(isModerator(participant.role) ? [modRoom(meetingId)] : []),
      ]);

      data.meetingId = meetingId;
      data.displayName = displayName;
      data.role = participant.role;
      data.chatEnabled = meeting.settings.chatEnabled;
      data.memberCheckedAt = Date.now();

      const recording = await this.recordings.isActive(meetingId);

      return {
        meetingId,
        displayName,
        role: participant.role,
        chatEnabled: meeting.settings.chatEnabled,
        recording,
      };
    });
  }

  @SubscribeMessage('meeting:leave')
  leave(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      this.session.leaveMeeting(socket);

      return { left: true };
    });
  }

  private async authenticate(socket: Socket): Promise<void> {
    const identity = await this.auth.authenticate(
      (socket.handshake.auth as { token?: unknown } | undefined)?.token,
    );

    Object.assign(socket.data as SocketData, {
      userId: identity.userId,
      token: identity.token,
      issuedAt: identity.issuedAt,
      authCheckedAt: Date.now(),
    });
  }
}
