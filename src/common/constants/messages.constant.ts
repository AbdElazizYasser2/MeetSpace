export const AuthMessages = {
  EMAIL_ALREADY_REGISTERED: 'Email is already registered',
  ACCOUNT_CREATED: 'Account created successfully',
  INVALID_CREDENTIALS: 'Invalid email or password',
  ACCOUNT_INACTIVE: 'Your account is inactive',
  LOGIN_SUCCESS: 'Login successful',
  LOGOUT_SUCCESS: 'Logged out successfully',
  LOGOUT_ALL_SUCCESS: 'Logged out from all devices',
  WELCOME_EMAIL_QUEUE_FAILED: 'Failed to queue welcome email',

  RESET_LINK_SENT:
    'If an account exists with this email, a reset link has been sent.',
  INVALID_RESET_TOKEN: 'Invalid or expired reset token',
  PASSWORD_RESET_SUCCESS: 'Your password has been updated successfully',

  INVALID_OR_EXPIRED_TOKEN: 'Invalid or expired token',
  MISSING_TOKEN: 'Missing token',
  TOKEN_REVOKED: 'Token revoked',

  USER_NOT_AUTHENTICATED: 'User is not authenticated',
  INSUFFICIENT_PERMISSIONS: 'You do not have permission',

  Jwt: {
    TOKEN_REQUIRED: 'Authorization token is required',
    INVALID_TOKEN: 'Invalid authorization token',
    INVALID_TOKEN_PAYLOAD: 'Invalid token payload',
    INVALID_OR_EXPIRED_TOKEN: 'Invalid or expired token',
    TOKEN_REVOKED: 'Token has been revoked',
  },
} as const;

export const UserMessages = {
  NOT_FOUND: 'User not found',
  NOTHING_TO_UPDATE: 'Nothing to update',

  WRONG_PASSWORD: 'Password is incorrect',
  SAME_PASSWORD: 'New password must be different from the current password',
  PASSWORD_CHANGED: 'Password changed successfully',
  PASSWORD_CHANGED_CONCURRENTLY:
    'Your password was changed by another request, please try again',

  EMAIL_ALREADY_VERIFIED: 'Your email is already verified',
  VERIFICATION_SENT: 'Verification email sent',
  VERIFICATION_UNAVAILABLE:
    'Could not send the verification email, please try again',
  EMAIL_VERIFIED: 'Email verified successfully',
  INVALID_VERIFICATION: 'Invalid or expired verification link',

  ACCOUNT_DELETED: 'Your account has been deleted',
  CANNOT_MODIFY_SELF: 'You cannot change your own status',
  CANNOT_MODIFY_ADMIN: 'You cannot change the status of another admin',
  ACCOUNT_INACTIVE: 'Your account is not active',
} as const;

export const DatabaseMessages = {
  RESOURCE_EXISTS: 'Resource already exists',
  RESOURCE_NOT_FOUND: 'Resource not found',
  RELATED_RESOURCE: 'Cannot perform this operation because related data exists',
  DATABASE_ERROR: 'A database error occurred',
} as const;

export const CommonMessages = {
  REQUEST_TIMEOUT: 'Request timed out. Please try again.',
} as const;

export const MeetingMessages = {
  NOT_FOUND: 'Meeting not found',
  INVALID_CODE: 'Invalid meeting code',
  INVALID_STATUS: 'This action is not allowed for the current meeting status',
  NOT_EDITABLE: 'Ended or cancelled meetings cannot be edited',
  LIVE_LOCKED:
    'While the meeting is live only the title, description and in-meeting settings can be changed',
  NOTHING_TO_UPDATE: 'Nothing to update',
  STATE_CHANGED:
    'The meeting was changed by someone else, please reload and try again',
  TOO_MANY_ACTIVE:
    'You have too many active meetings. End or cancel some first',
  START_IN_PAST: 'Start time must be in the future',
  START_TOO_FAR: 'Meetings can be scheduled at most one year ahead',
  INVALID_TIME_RANGE: 'End time must be after the start time',
  END_WITHOUT_START: 'An end time requires a start time',
  DURATION_TOO_LONG: 'A meeting cannot be longer than 24 hours',
  INVALID_FILTER_RANGE: 'from must be before to',
  MEDIA_UNAVAILABLE:
    'The meeting service is temporarily unavailable, please try again',
  ROOM_CLOSE_FAILED:
    'The meeting ended but closing the room failed, please try again',
} as const;

export const ParticipantMessages = {
  MEETING_NOT_FOUND: 'Meeting not found',
  USER_NOT_FOUND: 'User not found',
  NOT_FOUND: 'Participant not found',
  NOT_STARTED: 'The meeting has not started yet',
  ENDED: 'This meeting has ended',
  NOT_LIVE: 'This action is only available while the meeting is live',
  BLOCKED: 'You cannot join this meeting',
  NOT_ADMITTED: 'You have not been admitted to this meeting',
  WAITING_FULL: 'The waiting room is full, please try again shortly',
  STATE_CHANGED:
    'The participant was changed by someone else, please try again',
  NOT_MODERATOR: 'Only the host or a co-host can do this',
  HOST_ONLY: 'Only the host can do this',
  INVALID_STATUS:
    'This action is not allowed for the current participant status',
  CANNOT_REMOVE_HOST: 'The host cannot be removed',
  CANNOT_REMOVE_SELF: 'Use leave to exit the meeting',
  CANNOT_REMOVE_PEER: 'Co-hosts cannot remove other co-hosts',
  INVALID_ROLE_CHANGE: 'The role of this participant cannot be changed',
  TOO_MANY_CO_HOSTS: 'A meeting can have at most 10 co-hosts',
  MEDIA_UNAVAILABLE:
    'The meeting service is temporarily unavailable, please try again',
  DISCONNECT_FAILED:
    'The participant was removed but disconnecting them failed, please try again',
  LEFT: 'You left the meeting',
} as const;

export const InvitationMessages = {
  MEETING_NOT_FOUND: 'Meeting not found',
  MEETING_NOT_ACTIVE:
    'Invitations can only be sent for scheduled or live meetings',
  HOST_EMAIL_NOT_VERIFIED: 'Verify your email address before inviting others',
  TOO_MANY: 'A meeting can have at most 100 invitations',
  NOT_FOUND: 'Invitation not found',
  NOT_PENDING: 'Only pending invitations can be resent',
  RESEND_LIMIT: 'This invitation was already sent too many times',
  RESEND_COOLDOWN: 'Please wait a few minutes before resending this invitation',
  EMAIL_UNAVAILABLE: 'Could not send the email, please try again',
} as const;

export const SchedulingMessages = {
  MEETING_NOT_FOUND: 'Meeting not found',
  NOT_AVAILABLE:
    'Calendar files are only available for scheduled or live meetings',
  NO_SCHEDULE: 'This meeting has no scheduled time',
} as const;

export const SeriesMessages = {
  NOT_FOUND: 'Series not found',
  NOT_ACTIVE: 'This series is not active',
  INVALID_DATE: 'Invalid date, use YYYY-MM-DD',
  INVALID_TIMEZONE: 'Invalid time zone',
  START_IN_PAST: 'The first meeting must start in the future',
  START_TOO_FAR: 'The first meeting can be at most one year ahead',
  UNTIL_BEFORE_START: 'The end date must not be before the start date',
  UNTIL_TOO_FAR: 'A series can span at most three years',
  UNTIL_AND_COUNT: 'Use either until or count, not both',
  DAYS_ONLY_WEEKLY: 'daysOfWeek is only valid for weekly recurrence',
  NO_OCCURRENCES: 'The recurrence produces no meetings in the selected range',
  TOO_MANY_ACTIVE:
    'You have too many active recurring series. Cancel some first',
  NOTHING_TO_UPDATE: 'Nothing to update',
  HOST_EMAIL_NOT_VERIFIED: 'Verify your email address before inviting others',
  TOO_MANY_INVITEES: 'A series can have at most 100 invitees',
  INVALID_EMAIL: 'Invalid email address',
} as const;

export const ChatMessages = {
  EMPTY: 'Message cannot be empty',
  CANNOT_MESSAGE_SELF: 'You cannot message yourself',
  RECIPIENT_NOT_IN_MEETING: 'Recipient is not in this meeting',
  MEETING_NOT_FOUND: 'Meeting not found',
  DELETE_ONLY_WHILE_LIVE:
    'Messages can only be deleted while the meeting is live',
  NOT_FOUND: 'Message not found',
} as const;

export const RecordingMessages = {
  NOT_CONFIGURED: 'Recording is not available right now',
  MEETING_NOT_FOUND: 'Meeting not found',
  NOT_LIVE: 'Recording is only available while the meeting is live',
  NOT_ALLOWED: 'Recording is not enabled for this meeting',
  NOT_MODERATOR: 'Only the host or a co-host can control recording',
  ALREADY_RECORDING: 'This meeting is already being recorded',
  NOT_RECORDING: 'There is no active recording',
  STILL_STARTING: 'The recording is still starting, try again in a moment',
  LIMIT_REACHED:
    'You have too many stored recordings. Delete some before recording again',
  START_FAILED: 'Could not start the recording, please try again',
  STOP_FAILED: 'Could not stop the recording, please try again',
  NOT_FOUND: 'Recording not found',
  NOT_READY: 'The recording is not ready yet',
  STILL_OPEN: 'Stop the recording before deleting it',
  DELETE_FAILED: 'Could not delete the recording file, please try again',
  DOWNLOAD_UNAVAILABLE: 'Could not prepare the download, please try again',
} as const;

export const AccountCleanupMessages = {
  HAS_LIVE_MEETING:
    'You are hosting a live meeting. End it before deleting your account',
} as const;

export const HistoryMessages = {
  NOT_FOUND: 'Meeting not found',
  NOT_ENDED: 'The history is available after the meeting ends',
  INVALID_RANGE: 'from must be before to',
} as const;

export const ReportMessages = {
  INVALID_RANGE: 'from must be before to',
  RANGE_TOO_LARGE: 'The selected range is too large for this grouping',
  INVALID_TIMEZONE: 'Invalid time zone',
} as const;

export const ActivityMessages = {
  MEETING_NOT_FOUND: 'Meeting not found',
  INVALID_RANGE: 'from must be before to',
  INVALID_CURSOR: 'Invalid cursor',
} as const;

export const AdminMessages = {
  NO_PENDING_CLEANUP: 'There is no pending cleanup for this user',
  QUEUE_UNAVAILABLE: 'Could not queue the cleanup, please try again',
} as const;
