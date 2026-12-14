import { escapeHtml } from '../../../common/utils/html.util';

interface SeriesCancelledData {
  hostName: string;
  title: string;
  summary: string;
}

export const seriesCancelledTemplate = (data: SeriesCancelledData) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Recurring meeting cancelled: ${escapeHtml(data.title)}</h2>
    <p>${escapeHtml(data.hostName)} cancelled this series (${escapeHtml(data.summary)}). All upcoming meetings were cancelled.</p>
  </div>
`;
