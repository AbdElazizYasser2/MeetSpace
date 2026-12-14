import type { ReportGroupBy } from '../../../common/constants/reports.constant';

export interface Period {
  from: Date;
  to: Date;
  groupBy: ReportGroupBy;
  timezone: string;
}

export interface SeriesRow {
  _id: string;
  meetings: number;
  durationMs: number;
  attendances: number;
}

export interface HostFacets {
  summary: {
    meetings: number;
    durationMs: number;
    attendances: number;
    attended: number;
    attendedSeconds: number;
  }[];
  unique: { n: number }[];
  series: SeriesRow[];
  weekday: { _id: number; n: number }[];
  hours: { _id: number; n: number }[];
  top: { _id: string; meetings: number; seconds: number }[];
  ids: { _id: string }[];
}

export interface HostExtras {
  cancelled: number;
  missed: number;
  publicMessages: number;
  reactions: { total: number; handRaises: number };
  recordings: { count: number; bytes: number; seconds: number };
}

export interface AttendeeFacets {
  summary: { meetings: number; attended: number; seconds: number }[];
  hosts: { n: number }[];
  series: { _id: string; meetings: number; seconds: number }[];
}

export interface AdminMeetingFacets {
  summary: { meetings: number; durationMs: number; attendances: number }[];
  hosts: { n: number }[];
  series: SeriesRow[];
  topHosts: {
    _id: string;
    meetings: number;
    durationMs: number;
    attendances: number;
  }[];
}

export interface AdminCounts {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  live: number;
  upcoming: number;
  cancelled: number;
  missed: number;
  recordingsStored: { count: number; bytes: number };
  recordingsFailed: number;
  recordingsActive: number;
  pendingDeletions: number;
  stuckDeletions: number;
}
