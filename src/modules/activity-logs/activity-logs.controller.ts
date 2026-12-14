import { Controller, Get, Param, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { ActivityLogsQueryService } from './activity-logs-query.service';
import {
  ActivityQueryDto,
  AdminActivityQueryDto,
} from './dtos/activity-query.dto';

@Controller()
export class ActivityLogsController {
  constructor(private readonly queries: ActivityLogsQueryService) {}

  @Get('admin/activity-logs')
  @Auth(USER_ROLE.ADMIN)
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  admin(@Query() query: AdminActivityQueryDto) {
    return this.queries.listAdmin(query);
  }

  @Get('meetings/:id/activity')
  @Auth()
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  meeting(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: ActivityQueryDto,
  ) {
    return this.queries.listForMeeting(user.id, id, query);
  }
}
