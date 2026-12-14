export const PARTICIPANT_ROLE = {
  HOST: 'HOST',
  CO_HOST: 'CO_HOST',
  PARTICIPANT: 'PARTICIPANT',
} as const;

export type ParticipantRole =
  (typeof PARTICIPANT_ROLE)[keyof typeof PARTICIPANT_ROLE];

export const PARTICIPANT_STATUS = {
  WAITING: 'WAITING',
  ADMITTED: 'ADMITTED',
  LEFT: 'LEFT',
  DENIED: 'DENIED',
  REMOVED: 'REMOVED',
} as const;

export type ParticipantStatus =
  (typeof PARTICIPANT_STATUS)[keyof typeof PARTICIPANT_STATUS];
