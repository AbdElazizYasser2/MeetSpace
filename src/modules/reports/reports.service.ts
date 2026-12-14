import { Injectable } from '@nestjs/common';
import { ReportQueryDto } from './dtos/report-query.dto';
import { AdminReportService } from './services/admin-report.service';
import { AttendeeReportService } from './services/attendee-report.service';
import { HostReportService } from './services/host-report.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly host: HostReportService,
    private readonly attendee: AttendeeReportService,
    private readonly admin: AdminReportService,
  ) {}

  hostOverview(userId: string, query: ReportQueryDto) {
    return this.host.overview(userId, query);
  }

  attendeeOverview(userId: string, query: ReportQueryDto) {
    return this.attendee.overview(userId, query);
  }

  adminOverview(adminId: string, query: ReportQueryDto) {
    return this.admin.overview(adminId, query);
  }
}
