import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import {
  DownloadQueryDto,
  RecordingsQueryDto,
  UpdateRecordingDto,
} from './dtos/recordings.dto';
import { RecordingsService } from './recordings.service';

@Controller('recordings')
export class RecordingsController {
  constructor(private readonly recordingsService: RecordingsService) {}

  @Get()
  @Auth()
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RecordingsQueryDto,
  ) {
    return this.recordingsService.listMine(
      user.id,
      { page: query.page, limit: query.limit },
      query.status,
    );
  }

  @Get(':id')
  @Auth()
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.recordingsService.get(user.id, id);
  }

  @Get(':id/download')
  @Auth()
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: DownloadQueryDto,
  ) {
    return this.recordingsService.download(user.id, id, query.inline ?? false);
  }

  @Patch(':id')
  @Auth()
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateRecordingDto,
  ) {
    return this.recordingsService.setShared(user.id, id, dto.shared);
  }

  @Delete(':id')
  @Auth()
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.recordingsService.remove(user.id, id);
  }
}
