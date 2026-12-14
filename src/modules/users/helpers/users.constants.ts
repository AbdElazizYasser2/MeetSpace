export const PROFILE_FIELDS =
  'firstName lastName email avatar timezone role status emailVerifiedAt lastLoginAt createdAt updatedAt';

export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const VERIFICATION_TOKEN_PATTERN = /^[0-9a-f]{64}$/i;
