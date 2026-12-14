import type { Recording } from '../schemas/recording.schema';
import type { Viewer } from './recordings.types';

export function downloadFilename(
  title: string | undefined,
  date: Date,
): string {
  const slug = (title ?? '')
    .normalize('NFKD')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);

  return `${slug || 'meeting'}-${date.toISOString().slice(0, 10).replace(/-/g, '')}.mp4`;
}

export function toRecordingView(recording: Recording, viewer: Viewer) {
  const base = {
    id: recording._id,
    meetingId: recording.meetingId,
    status: recording.status,
    durationSeconds: recording.durationSeconds,
    sizeBytes: recording.sizeBytes,
    startedAt: recording.createdAt,
    endedAt: recording.endedAt,
    expiresAt: recording.expiresAt,
  };

  return viewer === 'HOST'
    ? {
        ...base,
        shared: recording.shared,
        endReason: recording.endReason,
        startedBy: recording.startedBy,
      }
    : base;
}
