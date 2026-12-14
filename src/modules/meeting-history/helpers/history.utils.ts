import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { Participant } from '../../participants/schemas/participant.schema';
import type { AttendedRow } from './history.types';

export function durationSeconds(meeting: {
  startedAt?: Date | null;
  endedAt?: Date | null;
}): number | null {
  if (!meeting.startedAt || !meeting.endedAt) {
    return null;
  }

  return Math.max(
    0,
    Math.round(
      (meeting.endedAt.getTime() - meeting.startedAt.getTime()) / 1000,
    ),
  );
}

export function toHostedItem(meeting: Meeting, participants: number) {
  return {
    id: meeting._id,
    code: meeting.code,
    title: meeting.title,
    seriesId: meeting.seriesId ?? null,
    scheduledStartAt: meeting.scheduledStartAt,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    durationSeconds: durationSeconds(meeting),
    participants,
  };
}

export function toAttendedItem(row: AttendedRow, hostName: string) {
  const { meeting } = row;

  return {
    id: meeting._id,
    title: meeting.title,
    hostName,
    seriesId: meeting.seriesId ?? null,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    durationSeconds: durationSeconds(meeting),
    role: row.role,
    joinedAt: row.firstJoinedAt ?? row.admittedAt,
    secondsAttended: row.totalSeconds ?? 0,
  };
}

export function toAttendanceItem(
  participant: Participant,
  displayName: string,
) {
  return {
    participantId: participant._id,
    userId: participant.userId,
    displayName,
    role: participant.role,
    status: participant.status,
    admittedAt: participant.admittedAt,
    firstJoinedAt: participant.firstJoinedAt ?? null,
    leftAt: participant.leftAt,
    totalSeconds: participant.totalSeconds ?? 0,
    attended: (participant.firstJoinedAt ?? null) !== null,
  };
}

const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value: string | number | Date | null): string {
  const text =
    value === null
      ? ''
      : value instanceof Date
        ? value.toISOString()
        : String(value);
  const safe = FORMULA_START.test(text) ? `'${text}` : text;

  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildAttendanceCsv(
  rows: ReturnType<typeof toAttendanceItem>[],
): string {
  const header = [
    'Name',
    'Role',
    'Status',
    'Admitted at',
    'First joined at',
    'Left at',
    'Minutes attended',
  ];

  const lines = rows.map((row) =>
    [
      row.displayName,
      row.role,
      row.status,
      row.admittedAt,
      row.firstJoinedAt,
      row.leftAt,
      Math.round((row.totalSeconds / 60) * 10) / 10,
    ]
      .map(csvCell)
      .join(','),
  );

  return `\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`;
}

export function attendanceFilename(title: string, date: Date): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);

  return `attendance-${slug || 'meeting'}-${date
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '')}.csv`;
}
