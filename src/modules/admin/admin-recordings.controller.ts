import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { AdminRecordingsQueryDto } from './dtos/admin-query.dto';
import { AdminRecordingsService } from './services/admin-recordings.service';

@Controller('admin/recordings')
@Auth(USER_ROLE.ADMIN)
export class AdminRecordingsController {
  constructor(private readonly adminRecordings: AdminRecordingsService) {}

  @Get()
  list(@Query() query: AdminRecordingsQueryDto) {
    return this.adminRecordings.list(query);
  }

  @Delete(':id')
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  remove(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.adminRecordings.remove(admin.id, id);
  }
}
