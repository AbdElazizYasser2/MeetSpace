import type { ActivityAction } from '../../../common/constants/activity.constant';
import type { ActivityMetadata } from '../schemas/activity-log.schema';

export interface ActivityEntry {
  action: ActivityAction;
  actorId?: string | null;
  targetUserId?: string | null;
  meetingId?: string | null;
  entityId?: string | null;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface ActivityFilter {
  meetingId?: string;
  actorId?: string;
  targetUserId?: string;
  entityId?: string;
  actions?: ActivityAction[];
  from?: Date;
  to?: Date;
}

export interface ActivityCursor {
  createdAt: Date;
  id: string;
}

export type { ActivityMetadata };
