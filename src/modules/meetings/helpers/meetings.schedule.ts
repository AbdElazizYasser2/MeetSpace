import { BadRequestException } from '@nestjs/common';
import { MeetingMessages } from '../../../common/constants/messages.constant';
import {
  DEFAULT_DURATION_MS,
  MAX_ADVANCE_MS,
  MAX_DURATION_MS,
  START_TOLERANCE_MS,
} from './meetings.constants';

interface ScheduleInput {
  start?: Date | null;
  end?: Date | null;
}

interface Schedule {
  start: Date | null;
  end: Date | null;
}

export function resolveSchedule(
  input: ScheduleInput,
  current?: Schedule,
): Schedule {
  const start =
    input.start !== undefined ? input.start : (current?.start ?? null);

  if (start === null) {
    if (input.end) {
      throw new BadRequestException(MeetingMessages.END_WITHOUT_START);
    }

    return { start: null, end: null };
  }

  let end: Date | null;

  if (input.end !== undefined) {
    end = input.end;
  } else if (input.start !== undefined && current?.start && current.end) {
    end = new Date(
      start.getTime() + (current.end.getTime() - current.start.getTime()),
    );
  } else {
    end = current?.end ?? null;
  }

  end ??= new Date(start.getTime() + DEFAULT_DURATION_MS);

  if (end <= start) {
    throw new BadRequestException(MeetingMessages.INVALID_TIME_RANGE);
  }

  if (end.getTime() - start.getTime() > MAX_DURATION_MS) {
    throw new BadRequestException(MeetingMessages.DURATION_TOO_LONG);
  }

  if (input.start !== undefined) {
    const now = Date.now();

    if (start.getTime() < now - START_TOLERANCE_MS) {
      throw new BadRequestException(MeetingMessages.START_IN_PAST);
    }

    if (start.getTime() > now + MAX_ADVANCE_MS) {
      throw new BadRequestException(MeetingMessages.START_TOO_FAR);
    }
  }

  return { start, end };
}
