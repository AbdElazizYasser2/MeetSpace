import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { AdminUsersQueryDto } from './dtos/admin-users-query.dto';
import { SetUserStatusDto } from './dtos/set-user-status.dto';
import { UsersService } from './users.service';

@Controller('admin/users')
@Auth(USER_ROLE.ADMIN)
export class UsersAdminController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  list(@Query() query: AdminUsersQueryDto) {
    const { page, limit, ...filter } = query;

    return this.usersService.findAll({ page, limit }, filter);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: SetUserStatusDto,
  ) {
    return this.usersService.setStatus(admin, id, dto.status);
  }
}
