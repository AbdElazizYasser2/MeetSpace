import { escapeHtml } from '../../../common/utils/html.util';

export const resetPasswordTemplate = (name: string, link: string) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Reset your password</h2>
    <p>Hello ${escapeHtml(name)},</p>
    <p>Click the button below to choose a new password. This link expires in 15 minutes.</p>
    <p>
      <a href="${escapeHtml(link)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Reset password
      </a>
    </p>
    <p>If you didn't request this, you can ignore this email.</p>
  </div>
`;
