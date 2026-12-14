import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { ACTIVITY_ACTION } from '../../common/constants/activity.constant';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { ChatMessages } from '../../common/constants/messages.constant';
import {
  PARTICIPANT_ROLE,
  PARTICIPANT_STATUS,
} from '../../common/constants/participants.constant';

import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { ActivityRecorderService } from '../activity-logs/activity-recorder.service';
import { MeetingsService } from '../meetings/meetings.service';
import { ParticipantsService } from '../participants/participants.service';
import { ChatRepository } from './chat.repository';
import { SendChatMessageDto } from './dtos/send-chat-message.dto';
import { CHAT_RETENTION_MS } from './helpers/chat.constants';

import {
  decodeCursor,
  encodeCursor,
  normalizeContent,
  toMessageView,
} from './helpers/chat.utils';
import type { ChatMessage } from './schemas/chat-message.schema';

@Injectable()
export class ChatService {
  constructor(
    private readonly chatRepository: ChatRepository,
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async send(
    ctx: { userId: string; meetingId: string },
    dto: SendChatMessageDto,
  ): Promise<{ message: ChatMessage; duplicate: boolean }> {
    const content = normalizeContent(dto.content);

    if (!content) {
      throw new BadRequestException(ChatMessages.EMPTY);
    }

    let recipientId: string | null = null;

    if (dto.to) {
      const to = dto.to.toLowerCase();

      if (to === ctx.userId) {
        throw new BadRequestException(ChatMessages.CANNOT_MESSAGE_SELF);
      }

      const entry = await this.participantsService.findEntry(ctx.meetingId, to);

      if (entry?.status !== PARTICIPANT_STATUS.ADMITTED) {
        throw new NotFoundException(ChatMessages.RECIPIENT_NOT_IN_MEETING);
      }

      recipientId = to;
    }

    return this.chatRepository.insert({
      meetingId: ctx.meetingId,
      senderId: ctx.userId,
      recipientId,
      content,
      clientMessageId: dto.clientMessageId ?? null,
      expireAt: new Date(Date.now() + CHAT_RETENTION_MS),
    });
  }

  async history(
    userId: string,
    meetingId: string,
    query: { limit: number; before?: string },
  ) {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(ChatMessages.MEETING_NOT_FOUND);
    }

    const entry = await this.participantsService.findEntry(meetingId, userId);

    if (
      entry?.status === PARTICIPANT_STATUS.REMOVED ||
      entry?.status === PARTICIPANT_STATUS.DENIED
    ) {
      throw new NotFoundException(ChatMessages.MEETING_NOT_FOUND);
    }

    const since =
      entry?.admittedAt ??
      (meeting.hostId === userId
        ? (meeting.startedAt ?? meeting.createdAt)
        : null);

    if (!since) {
      throw new NotFoundException(ChatMessages.MEETING_NOT_FOUND);
    }

    const rows = await this.chatRepository.findVisible(
      meetingId,
      userId,
      since,
      query.before ? decodeCursor(query.before) : null,
      query.limit + 1,
    );

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const names = await this.chatRepository.findUserNames([
      ...new Set(page.map((message) => message.senderId)),
    ]);

    return {
      items: page.map((message) =>
        toMessageView(message, names.get(message.senderId) ?? 'Unknown'),
      ),
      nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
    };
  }

  async remove(
    userId: string,
    meetingId: string,
    messageId: string,
  ): Promise<void> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting) {
      throw new NotFoundException(ChatMessages.NOT_FOUND);
    }

    if (meeting.status !== MEETING_STATUS.LIVE) {
      throw new ConflictException(ChatMessages.DELETE_ONLY_WHILE_LIVE);
    }

    const message = await this.chatRepository.findInMeeting(
      messageId,
      meetingId,
    );

    if (!message) {
      throw new NotFoundException(ChatMessages.NOT_FOUND);
    }

    if (message.senderId !== userId) {
      const entry = await this.participantsService.findEntry(meetingId, userId);
      const moderator =
        meeting.hostId === userId ||
        (entry?.status === PARTICIPANT_STATUS.ADMITTED &&
          entry.role === PARTICIPANT_ROLE.CO_HOST);

      if (!moderator || message.recipientId !== null) {
        throw new NotFoundException(ChatMessages.NOT_FOUND);
      }
    }

    if (!(await this.chatRepository.softDelete(messageId, userId))) {
      return;
    }

    if (message.senderId !== userId) {
      await this.activity.record({
        action: ACTIVITY_ACTION.CHAT_MESSAGE_REMOVED_BY_MODERATOR,
        actorId: userId,
        targetUserId: message.senderId,
        meetingId,
        entityId: messageId,
      });
    }

    this.events.emit({
      type: 'chat.message.deleted',
      meetingId,
      messageId,
      senderId: message.senderId,
      recipientId: message.recipientId,
    });
  }

  scrubUserMessages(userId: string) {
    return this.chatRepository.scrubBySender(userId);
  }
}
