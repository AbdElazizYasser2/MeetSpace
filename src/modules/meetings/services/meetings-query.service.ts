import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MeetingMessages } from '../../../common/constants/messages.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import type { MeetingsFilter } from '../helpers/meetings.types';
import { MeetingsRepository } from '../meetings.repository';

@Injectable()
export class MeetingsQueryService {
  constructor(private readonly meetingsRepository: MeetingsRepository) {}

  async listMine(
    hostId: string,
    pagination: PaginationParams,
    filter: MeetingsFilter,
  ) {
    if (filter.from && filter.to && filter.from > filter.to) {
      throw new BadRequestException(MeetingMessages.INVALID_FILTER_RANGE);
    }

    const params = { hostId, ...filter };
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.meetingsRepository.findMany(params, skip, take),
      this.meetingsRepository.countMany(params),
    ]);

    return buildPaginatedResult(items, total, pagination);
  }

  async getMine(hostId: string, id: string) {
    const meeting = await this.meetingsRepository.findForHost(id, hostId);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    return meeting;
  }

  async getByCode(code: string) {
    const meeting = await this.meetingsRepository.findByCode(code);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    const host = await this.meetingsRepository.findHostName(meeting.hostId);

    return {
      meeting,
      hostName: host ? `${host.firstName} ${host.lastName}` : 'Unknown',
    };
  }

  findRecordById(id: string) {
    return this.meetingsRepository.findById(id);
  }

  findRecordByCode(code: string) {
    return this.meetingsRepository.findByCode(code);
  }

  findRecentlyEnded(since: Date, limit: number) {
    return this.meetingsRepository.findRecentlyEnded(since, limit);
  }

  findRecordsByIds(ids: string[]) {
    return this.meetingsRepository.findByIds(ids);
  }
}
