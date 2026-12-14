import type { MeetingSettingsDto } from '../dtos/meeting-settings.dto';
import type { Meeting } from '../schemas/meeting.schema';

export function compact<T extends object>(value: T | undefined): Partial<T> {
  if (!value) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && v !== null),
  ) as Partial<T>;
}

export function toSettingsSet(
  settings?: MeetingSettingsDto,
): Record<string, boolean | number> {
  return Object.fromEntries(
    Object.entries(compact(settings)).map(([key, value]) => [
      `settings.${key}`,
      value,
    ]),
  ) as Record<string, boolean | number>;
}

export function toMeetingView(meeting: Meeting, joinBaseUrl: string | null) {
  return {
    id: meeting._id,
    code: meeting.code,
    title: meeting.title,
    description: meeting.description,
    hostId: meeting.hostId,
    status: meeting.status,
    scheduledStartAt: meeting.scheduledStartAt,
    scheduledEndAt: meeting.scheduledEndAt,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    cancelledAt: meeting.cancelledAt,
    settings: { ...meeting.settings },
    joinUrl: joinBaseUrl ? `${joinBaseUrl}/join/${meeting.code}` : null,
    seriesId: meeting.seriesId ?? null,
    occurrenceDate: meeting.occurrenceDate ?? null,
    createdAt: meeting.createdAt,
    updatedAt: meeting.updatedAt,
  };
}

export function toPublicView(meeting: Meeting, hostName: string) {
  return {
    id: meeting._id,
    code: meeting.code,
    title: meeting.title,
    hostName,
    status: meeting.status,
    scheduledStartAt: meeting.scheduledStartAt,
    waitingRoomEnabled: meeting.settings.waitingRoomEnabled,
  };
}
