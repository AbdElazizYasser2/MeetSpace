import type { RecurrenceFrequency } from '../../../../common/constants/series.constant';
import type { MeetingSettings } from '../../../meetings/schemas/meeting.schema';

export interface NewSeries {
  hostId: string;
  title: string;
  description: string | null;
  timezone: string;
  startDate: string;
  startTime: string;
  durationMinutes: number;
  recurrence: {
    frequency: RecurrenceFrequency;
    interval: number;
    daysOfWeek: number[];
    until: string | null;
    count: number | null;
  };
  settings: Partial<MeetingSettings>;
}

export interface NewOccurrence {
  hostId: string;
  title: string;
  description: string | null;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  settings: Partial<MeetingSettings>;
  seriesId: string;
  occurrenceDate: string;
}

export interface SeriesHost {
  email: string;
  emailVerifiedAt: Date | null;
  firstName: string;
  lastName: string;
  timezone: string;
  status: string;
}

export interface InviteeCopy {
  email: string;
  userId: string | null;
  message: string | null;
}

export interface MeetingStub {
  _id: string;
  scheduleVersion: number;
}
