import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { Recording } from '../../recordings/schemas/recording.schema';

export function toAdminMeetingItem(meeting: Meeting, hostName: string) {
  return {
    id: meeting._id,
    code: meeting.code,
    title: meeting.title,
    hostId: meeting.hostId,
    hostName,
    status: meeting.status,
    seriesId: meeting.seriesId ?? null,
    scheduledStartAt: meeting.scheduledStartAt,
    scheduledEndAt: meeting.scheduledEndAt,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    cancelledAt: meeting.cancelledAt,
    createdAt: meeting.createdAt,
  };
}

export function toAdminRecordingItem(recording: Recording, hostName: string) {
  return {
    id: recording._id,
    meetingId: recording.meetingId,
    hostId: recording.hostId,
    hostName,
    startedBy: recording.startedBy,
    status: recording.status,
    endReason: recording.endReason,
    shared: recording.shared,
    sizeBytes: recording.sizeBytes,
    durationSeconds: recording.durationSeconds,
    startedAt: recording.createdAt,
    endedAt: recording.endedAt,
    expiresAt: recording.expiresAt,
    deletedAt: recording.deletedAt,
  };
}
