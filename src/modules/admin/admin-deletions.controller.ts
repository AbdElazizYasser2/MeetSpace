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
import { AdminDeletionsQueryDto } from './dtos/admin-query.dto';
import { AdminDeletionsService } from './services/admin-deletions.service';

@Controller('admin/account-deletions')
@Auth(USER_ROLE.ADMIN)
export class AdminDeletionsController {
  constructor(private readonly adminDeletions: AdminDeletionsService) {}

  @Get()
  list(@Query() query: AdminDeletionsQueryDto) {
    return this.adminDeletions.list(
      { page: query.page, limit: query.limit },
      query.stuck ?? false,
    );
  }

  @Post(':userId/retry')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  retry(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('userId', ParseIdPipe) userId: string,
  ) {
    return this.adminDeletions.retry(admin.id, userId);
  }
}
