export interface NewInvitation {
  meetingId: string;
  invitedBy: string;
  email: string;
  userId: string | null;
  message: string | null;
}

export interface HostIdentity {
  email: string;
  firstName: string;
  lastName: string;
  timezone: string;
  emailVerifiedAt: Date | null;
}

export interface UserIdentity {
  email: string;
  emailVerifiedAt: Date | null;
}

export interface NewInvitation {
  meetingId: string;
  invitedBy: string;
  email: string;
  userId: string | null;
  message: string | null;
  scheduleNotifiedVersion: number;
}

export type InviteOutcome = 'INVITED' | 'ALREADY_INVITED' | 'SELF';

export interface InviteResult {
  email: string;
  result: InviteOutcome;
  emailQueued: boolean;
}
