export const REACTION_TYPES = [
  'THUMBS_UP',
  'CLAP',
  'HEART',
  'LAUGH',
  'WOW',
  'CELEBRATE',
] as const;

export type ReactionType = (typeof REACTION_TYPES)[number];

export const HANDS_FIELD = '_hands';
export const MAX_RAISED_HANDS = 100;
export const REACTION_RATE = { limit: 5, windowMs: 5_000 };
export const HAND_RATE = { limit: 5, windowMs: 10_000 };
