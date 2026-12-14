import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MeetingStatus } from '../../../../common/constants/meetings.constant';
import { SeriesMessages } from '../../../../common/constants/messages.constant';
import type { SeriesStatus } from '../../../../common/constants/series.constant';
import type { PaginationParams } from '../../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../../common/utils/pagination.util';
import { toMeetingView } from '../../../meetings/helpers/meetings.utils';
import { toSeriesView } from '../helpers/series.utils';
import { SeriesRepository } from '../series.repository';

@Injectable()
export class SeriesQueryService {
  private readonly joinBaseUrl: string | null;

  constructor(
    private readonly repository: SeriesRepository,
    config: ConfigService,
  ) {
    this.joinBaseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  async list(
    hostId: string,
    pagination: PaginationParams,
    status?: SeriesStatus,
  ) {
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findManyForHost(hostId, status, skip, take),
      this.repository.countManyForHost(hostId, status),
    ]);

    return buildPaginatedResult(items.map(toSeriesView), total, pagination);
  }

  async get(hostId: string, id: string) {
    const series = await this.repository.findForHost(id, hostId);

    if (!series) {
      throw new NotFoundException(SeriesMessages.NOT_FOUND);
    }

    return toSeriesView(series);
  }

  async occurrences(
    hostId: string,
    id: string,
    pagination: PaginationParams,
    status?: MeetingStatus,
  ) {
    const series = await this.repository.findForHost(id, hostId);

    if (!series) {
      throw new NotFoundException(SeriesMessages.NOT_FOUND);
    }

    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findOccurrences(id, status, skip, take),
      this.repository.countOccurrences(id, status),
    ]);

    return buildPaginatedResult(
      items.map((meeting) => toMeetingView(meeting, this.joinBaseUrl)),
      total,
      pagination,
    );
  }
}
