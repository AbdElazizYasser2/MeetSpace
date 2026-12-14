import { formatWhen } from '../../../common/utils/format-date.util';
import { escapeHtml } from '../../../common/utils/html.util';

interface SeriesInvitationData {
  hostName: string;
  title: string;
  summary: string;
  message: string | null;
  nextStartsAt: Date | null;
  timezone: string;
  nextJoinUrl: string | null;
}

export const seriesInvitationTemplate = (data: SeriesInvitationData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>${escapeHtml(data.hostName)} invited you to a recurring meeting</h2>
    <p><b>${escapeHtml(data.title)}</b></p>
    <p>${escapeHtml(data.summary)}</p>
    ${
      data.nextStartsAt
        ? `<p><b>Next meeting:</b> ${escapeHtml(formatWhen(data.nextStartsAt, data.timezone))}</p>`
        : ''
    }
    ${
      data.message
        ? `<p style="border-left:3px solid #ddd;padding-left:10px">${escapeHtml(data.message).replace(/\n/g, '<br>')}</p>`
        : ''
    }
    ${
      data.nextJoinUrl
        ? `<p><a href="${escapeHtml(data.nextJoinUrl)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">Next meeting link</a></p>`
        : ''
    }
    <p>You will receive a reminder before each meeting. You need an account with this email address (verified) to skip the waiting room.</p>
  </div>
`;
