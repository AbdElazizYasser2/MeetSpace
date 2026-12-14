import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MeetingMessages,
  ReportMessages,
} from '../../../common/constants/messages.constant';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { MeetingsService } from '../../meetings/meetings.service';
import { AdminRepository } from '../admin.repository';
import { AdminMeetingsQueryDto } from '../dtos/admin-query.dto';
import { toAdminMeetingItem } from '../helpers/admin.utils';

@Injectable()
export class AdminMeetingsService {
  constructor(
    private readonly repository: AdminRepository,
    private readonly meetingsService: MeetingsService,
  ) {}

  async list(query: AdminMeetingsQueryDto) {
    const { page, limit, ...rest } = query;
    const filter = {
      ...rest,
      hostId: rest.hostId?.toLowerCase(),
      seriesId: rest.seriesId?.toLowerCase(),
    };

    if (filter.from && filter.to && filter.from > filter.to) {
      throw new BadRequestException(ReportMessages.INVALID_RANGE);
    }

    const pagination = { page, limit };
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findMeetings(filter, skip, take),
      this.repository.countMeetings(filter),
    ]);

    const names = await this.repository.userNames([
      ...new Set(items.map((meeting) => meeting.hostId)),
    ]);

    return buildPaginatedResult(
      items.map((meeting) =>
        toAdminMeetingItem(meeting, names.get(meeting.hostId) ?? 'Unknown'),
      ),
      total,
      pagination,
    );
  }

  async get(id: string) {
    const meeting = await this.repository.findMeeting(id);

    if (!meeting) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    const [names, activity] = await Promise.all([
      this.repository.userNames([meeting.hostId]),
      this.repository.meetingActivity(id),
    ]);

    return {
      ...toAdminMeetingItem(meeting, names.get(meeting.hostId) ?? 'Unknown'),
      description: meeting.description,
      settings: { ...meeting.settings },
      activity,
    };
  }

  async end(adminId: string, id: string) {
    const meeting = await this.meetingsService.endByAdmin(adminId, id);

    return {
      id: meeting._id,
      status: meeting.status,
      endedAt: meeting.endedAt,
    };
  }

  async cancel(adminId: string, id: string) {
    const meeting = await this.meetingsService.cancelByAdmin(adminId, id);

    return {
      id: meeting._id,
      status: meeting.status,
      cancelledAt: meeting.cancelledAt,
    };
  }
}
