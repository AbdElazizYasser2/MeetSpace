import { formatWhen } from '../../../common/utils/format-date.util';
import { escapeHtml } from '../../../common/utils/html.util';

interface MeetingReminderData {
  title: string;
  hostName: string;
  startsAt: Date;
  timezone: string;
  joinUrl: string;
  isHost: boolean;
}

export const meetingReminderTemplate = (data: MeetingReminderData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Starting soon: ${escapeHtml(data.title)}</h2>
    <p>${
      data.isHost
        ? 'Your meeting'
        : `The meeting hosted by ${escapeHtml(data.hostName)}`
    } starts at <b>${escapeHtml(formatWhen(data.startsAt, data.timezone))}</b>.</p>
    <p>
      <a href="${escapeHtml(data.joinUrl)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        ${data.isHost ? 'Open the meeting' : 'Join meeting'}
      </a>
    </p>
  </div>
`;
