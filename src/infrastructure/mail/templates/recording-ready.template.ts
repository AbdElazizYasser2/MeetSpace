import { escapeHtml } from '../../../common/utils/html.util';

interface RecordingReadyData {
  name: string;
  title: string;
  durationMinutes: number | null;
  link: string;
  deleteOn: Date | null;
}

export const recordingReadyTemplate = (data: RecordingReadyData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Your recording is ready</h2>
    <p>Hello ${escapeHtml(data.name)},</p>
    <p>The recording of <b>${escapeHtml(data.title)}</b>${
      data.durationMinutes ? ` (${data.durationMinutes} min)` : ''
    } is ready.</p>
    <p>
      <a href="${escapeHtml(data.link)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Open recording
      </a>
    </p>
    ${
      data.deleteOn
        ? `<p>It will be deleted automatically on ${escapeHtml(data.deleteOn.toISOString().slice(0, 10))}.</p>`
        : ''
    }
  </div>
`;
