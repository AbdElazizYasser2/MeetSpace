import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import type { MeetingSettings } from '../schemas/meeting.schema';

export interface MeetingsFilter {
  status?: MeetingStatus;
  from?: Date;
  to?: Date;
}

export interface NewMeeting {
  hostId: string;
  title: string;
  description: string | null;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  settings: Partial<MeetingSettings>;
}
