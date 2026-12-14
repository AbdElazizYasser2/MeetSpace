import type { Meeting } from '../../meetings/schemas/meeting.schema';

export interface HostRecipient {
  email: string;
  firstName: string;
  lastName: string;
  timezone: string;
}

export interface MeetingMailContext {
  meeting: Meeting;
  hostName: string;
  timezone: string;
}
