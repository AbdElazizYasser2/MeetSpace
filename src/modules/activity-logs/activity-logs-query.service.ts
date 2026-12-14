import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HOST_VISIBLE_ACTIONS } from '../../common/constants/activity.constant';
import { ActivityMessages } from '../../common/constants/messages.constant';
import { ActivityLogsRepository } from './activity-logs.repository';
import {
  ActivityQueryDto,
  AdminActivityQueryDto,
} from './dtos/activity-query.dto';
import type { ActivityFilter } from './helpers/activity.types';
import {
  decodeCursor,
  encodeCursor,
  toActivityView,
} from './helpers/activity.utils';

@Injectable()
export class ActivityLogsQueryService {
  constructor(private readonly repository: ActivityLogsRepository) {}

  listAdmin(query: AdminActivityQueryDto) {
    return this.page(
      {
        actorId: query.actorId?.toLowerCase(),
        targetUserId: query.targetUserId?.toLowerCase(),
        meetingId: query.meetingId?.toLowerCase(),
        entityId: query.entityId?.toLowerCase(),
        actions: query.actions,
        from: query.from,
        to: query.to,
      },
      query,
    );
  }

  async listForMeeting(
    hostId: string,
    meetingId: string,
    query: ActivityQueryDto,
  ) {
    if (!(await this.repository.isHostOf(meetingId, hostId))) {
      throw new NotFoundException(ActivityMessages.MEETING_NOT_FOUND);
    }

    const visible = query.actions
      ? query.actions.filter((action) => HOST_VISIBLE_ACTIONS.includes(action))
      : HOST_VISIBLE_ACTIONS;

    if (visible.length === 0) {
      return { items: [], nextCursor: null };
    }

    const result = await this.page(
      { meetingId, actions: visible, from: query.from, to: query.to },
      query,
    );

    return {
      ...result,
      items: result.items.map((item) =>
        item.metadata?.by === 'ADMIN'
          ? { ...item, actor: { id: null, displayName: 'Administrator' } }
          : item,
      ),
    };
  }

  private async page(filter: ActivityFilter, query: ActivityQueryDto) {
    if (filter.from && filter.to && filter.from > filter.to) {
      throw new BadRequestException(ActivityMessages.INVALID_RANGE);
    }

    const rows = await this.repository.findPage(
      filter,
      query.before ? decodeCursor(query.before) : null,
      query.limit,
    );

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;

    const names = await this.repository.userNames([
      ...new Set(
        items.flatMap((log) =>
          [log.actorId, log.targetUserId].filter((id): id is string =>
            Boolean(id),
          ),
        ),
      ),
    ]);

    return {
      items: items.map((log) => toActivityView(log, names)),
      nextCursor: hasMore ? encodeCursor(items[items.length - 1]) : null,
    };
  }
}
