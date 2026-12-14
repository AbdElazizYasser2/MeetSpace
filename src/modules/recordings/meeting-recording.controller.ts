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
import { ALL_ROLES } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dtos/pagination-query.dto';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { RecordingsService } from './recordings.service';

@Controller('meetings')
export class MeetingRecordingController {
  constructor(private readonly recordingsService: RecordingsService) {}

  @Post(':id/recording/start')
  @Auth(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.recordingsService.start(user.id, id);
  }

  @Post(':id/recording/stop')
  @Auth()
  @HttpCode(HttpStatus.OK)
  stop(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.recordingsService.stop(user.id, id);
  }

  @Get(':id/recording')
  @Auth()
  current(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.recordingsService.current(user.id, id);
  }

  @Get(':id/recordings')
  @Auth()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.recordingsService.listForMeeting(user.id, id, {
      page: query.page,
      limit: query.limit,
    });
  }
}
