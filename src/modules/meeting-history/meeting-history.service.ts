import { Injectable } from '@nestjs/common';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import type { HistoryFilter } from './helpers/history.types';
import { HistoryAttendanceService } from './services/history-attendance.service';
import { HistoryDetailService } from './services/history-detail.service';
import { HistoryListService } from './services/history-list.service';

@Injectable()
export class MeetingHistoryService {
  constructor(
    private readonly lists: HistoryListService,
    private readonly details: HistoryDetailService,
    private readonly attendance: HistoryAttendanceService,
  ) {}

  hosted(hostId: string, pagination: PaginationParams, filter: HistoryFilter) {
    return this.lists.hosted(hostId, pagination, filter);
  }

  attended(
    userId: string,
    pagination: PaginationParams,
    filter: HistoryFilter,
  ) {
    return this.lists.attended(userId, pagination, filter);
  }

  detail(userId: string, meetingId: string) {
    return this.details.get(userId, meetingId);
  }

  attendanceReport(
    hostId: string,
    meetingId: string,
    pagination: PaginationParams,
  ) {
    return this.attendance.report(hostId, meetingId, pagination);
  }

  attendanceCsv(hostId: string, meetingId: string) {
    return this.attendance.exportCsv(hostId, meetingId);
  }
}
