const CRLF = '\r\n';

function formatUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function escapeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function fold(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;

  for (const char of line) {
    const size = Buffer.byteLength(char, 'utf8');

    if (bytes + size > limit) {
      parts.push(current);
      current = ' ';
      bytes = 1;
      limit = 75;
    }

    current += char;
    bytes += size;
  }

  parts.push(current);

  return parts.join(CRLF);
}

interface MeetingIcsInput {
  uid: string;
  title: string;
  start: Date;
  end: Date;
  joinUrl: string | null;
  hostName: string;
  sequence: number;
}

export function buildMeetingIcs(input: MeetingIcsInput): string {
  const description = [
    `Hosted by ${input.hostName}`,
    ...(input.joinUrl ? [`Join: ${input.joinUrl}`] : []),
  ].join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//meet-space//Meetings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${input.uid}@meet-space`,
    `DTSTAMP:${formatUtc(new Date())}`,
    `DTSTART:${formatUtc(input.start)}`,
    `DTEND:${formatUtc(input.end)}`,
    `SEQUENCE:${input.sequence}`,
    `SUMMARY:${escapeText(input.title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(input.joinUrl ? [`URL:${input.joinUrl}`] : []),
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.map(fold).join(CRLF) + CRLF;
}
