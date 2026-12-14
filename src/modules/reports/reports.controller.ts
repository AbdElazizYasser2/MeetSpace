import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ReportQueryDto } from './dtos/report-query.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
@Throttle({ short: { ttl: 60_000, limit: 10 } })
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('host/overview')
  @Auth()
  host(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportQueryDto) {
    return this.reportsService.hostOverview(user.id, query);
  }

  @Get('attendee/overview')
  @Auth()
  attendee(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.attendeeOverview(user.id, query);
  }

  @Get('admin/overview')
  @Auth(USER_ROLE.ADMIN)
  admin(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.adminOverview(user.id, query);
  }
}
