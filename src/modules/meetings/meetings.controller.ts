import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ALL_ROLES } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { ParseMeetingCodePipe } from './../../common/pipes/parse-meeting-code.pipe';
import { CreateMeetingDto } from './dtos/create-meeting.dto';
import { MeetingsQueryDto } from './dtos/meetings-query.dto';
import { UpdateMeetingDto } from './dtos/update-meeting.dto';
import { MeetingsService } from './meetings.service';

@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Post()
  @Auth(...ALL_ROLES)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMeetingDto,
  ) {
    return this.meetingsService.create(user.id, dto);
  }

  @Get()
  @Auth()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MeetingsQueryDto,
  ) {
    const { page, limit, ...filter } = query;

    return this.meetingsService.listMine(user.id, { page, limit }, filter);
  }

  @Get('code/:code')
  @Auth()
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  byCode(@Param('code', ParseMeetingCodePipe) code: string) {
    return this.meetingsService.getByCode(code);
  }

  @Get(':id')
  @Auth()
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.meetingsService.getMine(user.id, id);
  }

  @Patch(':id')
  @Auth(...ALL_ROLES)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateMeetingDto,
  ) {
    return this.meetingsService.update(user.id, id, dto);
  }

  @Post(':id/start')
  @Auth(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.meetingsService.start(user.id, id);
  }

  @Post(':id/end')
  @Auth()
  @HttpCode(HttpStatus.OK)
  end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.meetingsService.end(user.id, id);
  }

  @Post(':id/cancel')
  @Auth()
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.meetingsService.cancel(user.id, id);
  }
}
