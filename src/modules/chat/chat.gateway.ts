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
  userRoom,
} from '../realtime/realtime.constants';
import { RealtimeError } from '../realtime/realtime.errors';
import { ChatService } from './chat.service';
import { SendChatMessageDto } from './dtos/send-chat-message.dto';
import { CHAT_RATE } from './helpers/chat.constants';
import { toMessageView } from './helpers/chat.utils';

@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class ChatGateway implements OnGatewayInit {
  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly chat: ChatService,
    private readonly session: RealtimeSessionService,
    private readonly events: DomainEventsService,
  ) {}

  afterInit() {
    this.events.listen(
      'chat.message.deleted',
      ({ meetingId, messageId, senderId, recipientId }) => {
        const rooms = recipientId
          ? [userRoom(meetingId, senderId), userRoom(meetingId, recipientId)]
          : [meetingRoom(meetingId)];

        this.server.to(rooms).emit('chat:deleted', { meetingId, messageId });
      },
    );
  }

  @SubscribeMessage('chat:send')
  send(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.session.run(async () => {
      const dto = parsePayload(SendChatMessageDto, body);
      const ctx = await this.session.context(socket);

      if (!ctx.chatEnabled) {
        throw new RealtimeError(
          'CHAT_DISABLED',
          'Chat is disabled in this meeting',
        );
      }

      await this.session.rateLimit(
        ctx,
        'chat',
        CHAT_RATE.limit,
        CHAT_RATE.windowMs,
      );

      const { message, duplicate } = await this.chat.send(ctx, dto);
      const view = toMessageView(message, ctx.displayName);

      if (!duplicate) {
        const rooms = view.recipientId
          ? [
              userRoom(ctx.meetingId, view.recipientId),
              userRoom(ctx.meetingId, ctx.userId),
            ]
          : [meetingRoom(ctx.meetingId)];

        socket.to(rooms).emit('chat:message', view);
      }

      return view;
    });
  }
}
