import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ActivityMessages } from '../../../common/constants/messages.constant';
import type { ActivityLog } from '../schemas/activity-log.schema';
import {
  MAX_METADATA_KEYS,
  MAX_METADATA_VALUE,
  METADATA_KEY_PATTERN,
} from './activity.constants';
import type { ActivityCursor, ActivityMetadata } from './activity.types';

export function sanitizeMetadata(
  input: Record<string, unknown> | undefined,
): ActivityMetadata {
  const result: ActivityMetadata = {};

  if (!input) {
    return result;
  }

  for (const [key, value] of Object.entries(input)) {
    if (Object.keys(result).length >= MAX_METADATA_KEYS) {
      break;
    }

    if (!METADATA_KEY_PATTERN.test(key)) {
      continue;
    }

    if (value === null || typeof value === 'boolean') {
      result[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = value;
    } else if (typeof value === 'string') {
      result[key] = value.slice(0, MAX_METADATA_VALUE);
    }
  }

  return result;
}

export function encodeCursor(log: { createdAt: Date; _id: string }): string {
  return Buffer.from(`${log.createdAt.toISOString()}|${log._id}`).toString(
    'base64url',
  );
}

export function decodeCursor(value: string): ActivityCursor {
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
    throw new BadRequestException(ActivityMessages.INVALID_CURSOR);
  }
}

export function toActivityView(log: ActivityLog, names: Map<string, string>) {
  const person = (id: string | null) =>
    id ? { id, displayName: names.get(id) ?? 'Unknown' } : null;

  return {
    id: log._id,
    action: log.action,
    actor: person(log.actorId),
    target: person(log.targetUserId),
    meetingId: log.meetingId,
    entityId: log.entityId,
    metadata: log.metadata ?? {},
    createdAt: log.createdAt,
  };
}
