import { formatWhen } from '../../../common/utils/format-date.util';
import { escapeHtml } from '../../../common/utils/html.util';

interface MeetingCancelledData {
  title: string;
  hostName: string;
  wasScheduledFor: Date | null;
  timezone: string;
}

export const meetingCancelledTemplate = (data: MeetingCancelledData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Meeting cancelled: ${escapeHtml(data.title)}</h2>
    <p>${escapeHtml(data.hostName)} cancelled this meeting${
      data.wasScheduledFor
        ? ` that was scheduled for ${escapeHtml(formatWhen(data.wasScheduledFor, data.timezone))}`
        : ''
    }.</p>
  </div>
`;
