export const SEND_EMAIL_QUEUE = 'send-email';

export enum SendEmailJob {
  WELCOME = 'welcome',
  EMAIL_VERIFICATION = 'email-verification',
  PASSWORD_RESET = 'password-reset',
  PASSWORD_CHANGED = 'password-changed',

  MEETING_INVITATION = 'meeting-invitation',
  MEETING_REMINDER = 'meeting-reminder',
  MEETING_CANCELLED = 'meeting-cancelled',
  MEETING_RESCHEDULED = 'meeting-rescheduled',

  PARTICIPANT_JOINED = 'participant-joined',
  RECORDING_READY = 'recording-ready',

  SERIES_INVITATION = 'series-invitation',
  SERIES_RESCHEDULED = 'series-rescheduled',
  SERIES_CANCELLED = 'series-cancelled',
}

export interface SendEmailPayload {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

export const sendEmailJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential' as const,
    delay: 5000,
  },
  removeOnComplete: 100,
  removeOnFail: 500,
};
