import { escapeHtml } from '../../../common/utils/html.util';

interface MeetingInvitationData {
  hostName: string;
  title: string;
  message: string | null;
  startsAt: Date | null;
  timezone: string;
  joinUrl: string;
}

function formatWhen(date: Date, timeZone: string): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone,
    }).format(date);

    return `${formatted} (${timeZone})`;
  } catch {
    return `${date.toISOString()} (UTC)`;
  }
}

export const meetingInvitationTemplate = (data: MeetingInvitationData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>${escapeHtml(data.hostName)} invited you to a meeting</h2>
    <p><b>${escapeHtml(data.title)}</b></p>
    <p>${
      data.startsAt
        ? `<b>When:</b> ${escapeHtml(formatWhen(data.startsAt, data.timezone))}`
        : 'The meeting starts when the host opens it.'
    }</p>
    ${
      data.message
        ? `<p style="border-left:3px solid #ddd;padding-left:10px">${escapeHtml(data.message).replace(/\n/g, '<br>')}</p>`
        : ''
    }
    <p>
      <a href="${escapeHtml(data.joinUrl)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Join meeting
      </a>
    </p>
    <p>You need an account with this email address (verified) to skip the waiting room.</p>
  </div>
`;
