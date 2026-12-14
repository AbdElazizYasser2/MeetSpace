import { escapeHtml } from '../../../common/utils/html.util';

export const emailVerificationTemplate = (name: string, link: string) => `
  <div style="font-family: Arial, sans-serif">
    <h2>Verify your email</h2>
    <p>Hello ${escapeHtml(name)},</p>
    <p>Click the button below to verify your email address. This link expires in 24 hours.</p>
    <p>
      <a href="${escapeHtml(link)}" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Verify email
      </a>
    </p>
    <p>If you didn't create an account, you can ignore this email.</p>
  </div>
`;
