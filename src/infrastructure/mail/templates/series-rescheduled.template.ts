import { formatWhen } from '../../../common/utils/format-date.util';
import { escapeHtml } from '../../../common/utils/html.util';

interface SeriesRescheduledData {
  hostName: string;
  title: string;
  summary: string;
  nextStartsAt: Date | null;
  timezone: string;
  nextJoinUrl: string | null;
}

export const seriesRescheduledTemplate = (data: SeriesRescheduledData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Recurring meeting updated: ${escapeHtml(data.title)}</h2>
    <p>${escapeHtml(data.hostName)} changed the time of this series.</p>
    <p><b>Now:</b> ${escapeHtml(data.summary)}</p>
    ${
      data.nextStartsAt
        ? `<p><b>Next meeting:</b> ${escapeHtml(formatWhen(data.nextStartsAt, data.timezone))}</p>`
        : ''
    }
    ${
      data.nextJoinUrl
        ? `<p><a href="${escapeHtml(data.nextJoinUrl)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">Next meeting link</a></p>`
        : ''
    }
  </div>
`;
