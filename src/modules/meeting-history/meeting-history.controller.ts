import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dtos/pagination-query.dto';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import {
  HistoryQueryDto,
  HostedHistoryQueryDto,
} from './dtos/history-query.dto';
import { MeetingHistoryService } from './meeting-history.service';

@Controller('history')
export class MeetingHistoryController {
  constructor(private readonly historyService: MeetingHistoryService) {}

  @Get('hosted')
  @Auth()
  hosted(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: HostedHistoryQueryDto,
  ) {
    const { page, limit, ...filter } = query;

    return this.historyService.hosted(user.id, { page, limit }, filter);
  }

  @Get('attended')
  @Auth()
  attended(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: HistoryQueryDto,
  ) {
    const { page, limit, ...filter } = query;

    return this.historyService.attended(user.id, { page, limit }, filter);
  }

  @Get('meetings/:id')
  @Auth()
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.historyService.detail(user.id, id);
  }

  @Get('meetings/:id/attendance')
  @Auth()
  attendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.historyService.attendanceReport(user.id, id, {
      page: query.page,
      limit: query.limit,
    });
  }

  @Get('meetings/:id/attendance/export')
  @Auth()
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { filename, csv } = await this.historyService.attendanceCsv(
      user.id,
      id,
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');

    return csv;
  }
}
