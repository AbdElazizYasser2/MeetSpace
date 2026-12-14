import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { AdminUsersService } from './services/admin-users.service';

@Controller('admin/users')
@Auth(USER_ROLE.ADMIN)
export class AdminUsersController {
  constructor(private readonly adminUsers: AdminUsersService) {}

  @Get(':id/overview')
  overview(@Param('id', ParseIdPipe) id: string) {
    return this.adminUsers.overview(id);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  revokeSessions(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.adminUsers.revokeSessions(admin, id);
  }

  @Delete(':id')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  async remove(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return { message: await this.adminUsers.delete(admin, id) };
  }
}
