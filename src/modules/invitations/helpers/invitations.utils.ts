import type { Invitation } from '../schemas/invitation.schema';

export function normalizeEmails(emails: string[]): string[] {
  return [...new Set(emails.map((email) => email.trim().toLowerCase()))];
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function toInvitationView(invitation: Invitation) {
  return {
    id: invitation._id,
    meetingId: invitation.meetingId,
    email: invitation.email,
    status: invitation.status,
    message: invitation.message,
    sendCount: invitation.sendCount,
    lastSentAt: invitation.lastSentAt,
    acceptedAt: invitation.acceptedAt,
    revokedAt: invitation.revokedAt,
    createdAt: invitation.createdAt,
  };
}
