import { formatWhen } from '../../../common/utils/format-date.util';
import { escapeHtml } from '../../../common/utils/html.util';

interface MeetingRescheduledData {
  title: string;
  hostName: string;
  startsAt: Date | null;
  timezone: string;
  joinUrl: string;
}

export const meetingRescheduledTemplate = (data: MeetingRescheduledData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Meeting time changed: ${escapeHtml(data.title)}</h2>
    <p>${escapeHtml(data.hostName)} updated the schedule.</p>
    <p>${
      data.startsAt
        ? `<b>New time:</b> ${escapeHtml(formatWhen(data.startsAt, data.timezone))}`
        : 'The meeting no longer has a fixed time. It starts when the host opens it.'
    }</p>
    <p>
      <a href="${escapeHtml(data.joinUrl)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Meeting link
      </a>
    </p>
  </div>
`;
