import { escapeHtml } from '../../../common/utils/html.util';

export const passwordChangedTemplate = (name: string) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Your password was changed</h2>
    <p>Hello ${escapeHtml(name)},</p>
    <p>The password for your account was just changed, and you were signed out of your other devices.</p>
    <p>If this wasn't you, reset your password immediately and contact support.</p>
  </div>
`;
