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
import { parsePayload } from '../realtime/parse-payload';
import { RealtimeSessionService } from '../realtime/realtime-session.service';
import {
  REALTIME_NAMESPACE,
  meetingRoom,
} from '../realtime/realtime.constants';
import { LowerHandDto, SendReactionDto } from './dtos/reaction.dto';
import { HAND_RATE, REACTION_RATE } from './helpers/reactions.constants';
import { ReactionsService } from './reactions.service';

@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class ReactionsGateway implements OnGatewayInit {
  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly reactions: ReactionsService,
    private readonly session: RealtimeSessionService,
    private readonly events: DomainEventsService,
  ) {}

  afterInit() {
    this.events.listen(
      'participant.access.revoked',
      async ({ meetingId, userId }) => {
        if (await this.reactions.lowerHand(meetingId, userId)) {
          this.server
            .in(meetingRoom(meetingId))
            .emit('hand:lowered', { userId });
        }
      },
    );
  }

  @SubscribeMessage('reaction:send')
  send(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(SendReactionDto, body);
      const ctx = await this.session.context(socket);

      await this.session.rateLimit(
        ctx,
        'reaction',
        REACTION_RATE.limit,
        REACTION_RATE.windowMs,
      );
      await this.reactions.react(ctx, dto.reaction);

      socket.to(meetingRoom(ctx.meetingId)).emit('reaction:received', {
        userId: ctx.userId,
        reaction: dto.reaction,
        at: Date.now(),
      });

      return { sent: true };
    });
  }

  @SubscribeMessage('hand:raise')
  raise(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      const ctx = await this.session.context(socket);

      await this.session.rateLimit(
        ctx,
        'hand',
        HAND_RATE.limit,
        HAND_RATE.windowMs,
      );

      const { position, added } = await this.reactions.raiseHand(ctx);

      if (added) {
        socket.to(meetingRoom(ctx.meetingId)).emit('hand:raised', {
          userId: ctx.userId,
          position,
        });
      }

      return { raised: true, position };
    });
  }

  @SubscribeMessage('hand:lower')
  lower(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      const ctx = await this.session.context(socket);

      await this.session.rateLimit(
        ctx,
        'hand',
        HAND_RATE.limit,
        HAND_RATE.windowMs,
      );

      if (await this.reactions.lowerHand(ctx.meetingId, ctx.userId)) {
        socket.to(meetingRoom(ctx.meetingId)).emit('hand:lowered', {
          userId: ctx.userId,
        });
      }

      return { raised: false };
    });
  }

  @SubscribeMessage('hand:lower-other')
  lowerOther(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(LowerHandDto, body);
      const ctx = await this.session.context(socket);

      await this.session.rateLimit(
        ctx,
        'hand',
        HAND_RATE.limit,
        HAND_RATE.windowMs,
      );

      const lowered = await this.reactions.lowerOther(ctx, dto.userId);

      if (lowered) {
        this.server.in(meetingRoom(ctx.meetingId)).emit('hand:lowered', {
          userId: dto.userId.toLowerCase(),
          by: ctx.userId,
        });
      }

      return { lowered };
    });
  }

  @SubscribeMessage('hand:list')
  list(@ConnectedSocket() socket: Socket) {
    return this.session.run(async () => {
      const ctx = await this.session.context(socket);

      return { hands: await this.reactions.listHands(ctx.meetingId) };
    });
  }
}
