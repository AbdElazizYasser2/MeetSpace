import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import type { RecordingStatus } from '../../../common/constants/recordings.constant';

export interface AdminMeetingsFilter {
  status?: MeetingStatus;
  hostId?: string;
  seriesId?: string;
  search?: string;
  from?: Date;
  to?: Date;
}

export interface AdminRecordingsFilter {
  status?: RecordingStatus;
  hostId?: string;
  meetingId?: string;
}

export interface MeetingActivity {
  admitted: number;
  connectedNow: number;
  waiting: number;
  removed: number;
  activeRecording: boolean;
  messages: number;
}

export interface UserActivityStats {
  hostedByStatus: Record<string, number>;
  attendedMeetings: number;
  removedFromMeetings: number;
  recordings: { count: number; bytes: number };
}
