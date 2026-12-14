import { BadRequestException, Injectable } from '@nestjs/common';
import { HistoryMessages } from '../../../common/constants/messages.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import type { HistoryFilter } from '../helpers/history.types';
import { toAttendedItem, toHostedItem } from '../helpers/history.utils';
import { MeetingHistoryRepository } from '../meeting-history.repository';

@Injectable()
export class HistoryListService {
  constructor(private readonly repository: MeetingHistoryRepository) {}

  async hosted(
    hostId: string,
    pagination: PaginationParams,
    filter: HistoryFilter,
  ) {
    this.assertRange(filter);

    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findHosted(hostId, filter, skip, take),
      this.repository.countHosted(hostId, filter),
    ]);

    const counts = await this.repository.countAdmittedByMeeting(
      items.map((meeting) => meeting._id),
    );

    return buildPaginatedResult(
      items.map((meeting) =>
        toHostedItem(meeting, counts.get(meeting._id) ?? 0),
      ),
      total,
      pagination,
    );
  }

  async attended(
    userId: string,
    pagination: PaginationParams,
    filter: HistoryFilter,
  ) {
    this.assertRange(filter);

    const { skip, take } = getSkipTake(pagination);
    const { items, total } = await this.repository.findAttended(
      userId,
      filter,
      skip,
      take,
    );

    const hostNames = await this.repository.userNames([
      ...new Set(items.map((row) => row.meeting.hostId)),
    ]);

    return buildPaginatedResult(
      items.map((row) =>
        toAttendedItem(row, hostNames.get(row.meeting.hostId) ?? 'Unknown'),
      ),
      total,
      pagination,
    );
  }

  private assertRange(filter: HistoryFilter) {
    if (filter.from && filter.to && filter.from > filter.to) {
      throw new BadRequestException(HistoryMessages.INVALID_RANGE);
    }
  }
}
