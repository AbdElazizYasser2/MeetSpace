import type { ParticipantRole } from '../../../common/constants/participants.constant';
import type { Meeting } from '../../meetings/schemas/meeting.schema';

export interface HistoryFilter {
  from?: Date;
  to?: Date;
  search?: string;
  seriesId?: string;
}

export interface AttendedRow {
  meeting: Meeting;
  role: ParticipantRole;
  admittedAt: Date | null;
  firstJoinedAt: Date | null;
  leftAt: Date | null;
  totalSeconds: number | null;
}

export interface ParticipantStats {
  admitted: number;
  attended: number;
  removed: number;
  denied: number;
  coHosts: number;
  totalSeconds: number;
}

export interface RecordingCounts {
  total: number;
  completed: number;
  shared: number;
}

export interface InvitationCounts {
  total: number;
  accepted: number;
}
