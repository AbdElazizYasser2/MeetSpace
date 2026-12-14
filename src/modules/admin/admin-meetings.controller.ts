import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { AdminMeetingsQueryDto } from './dtos/admin-query.dto';
import { AdminMeetingsService } from './services/admin-meetings.service';

@Controller('admin/meetings')
@Auth(USER_ROLE.ADMIN)
export class AdminMeetingsController {
  constructor(private readonly adminMeetings: AdminMeetingsService) {}

  @Get()
  list(@Query() query: AdminMeetingsQueryDto) {
    return this.adminMeetings.list(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.adminMeetings.get(id);
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  end(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.adminMeetings.end(admin.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  cancel(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.adminMeetings.cancel(admin.id, id);
  }
}
