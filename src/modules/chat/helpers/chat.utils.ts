import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ChatMessage } from '../schemas/chat-message.schema';

const FORBIDDEN_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

export function normalizeContent(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(FORBIDDEN_CHARS, '').trim();
}

export function encodeCursor(message: {
  createdAt: Date;
  _id: string;
}): string {
  return Buffer.from(
    `${message.createdAt.toISOString()}|${message._id}`,
  ).toString('base64url');
}

export function decodeCursor(value: string): { createdAt: Date; id: string } {
  try {
    const [iso, id] = Buffer.from(value, 'base64url')
      .toString('utf8')
      .split('|');
    const createdAt = new Date(iso);

    if (!id || Number.isNaN(createdAt.getTime()) || !isUUID(id)) {
      throw new Error('bad cursor');
    }

    return { createdAt, id };
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

export function toMessageView(message: ChatMessage, senderName: string) {
  return {
    id: message._id,
    meetingId: message.meetingId,
    senderId: message.senderId,
    senderName,
    recipientId: message.recipientId,
    content: message.content,
    createdAt: message.createdAt,
  };
}
