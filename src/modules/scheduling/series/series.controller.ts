import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ALL_ROLES } from '../../../common/constants/users.constant';
import { Auth } from '../../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ParseEmailPipe } from '../../../common/pipes/parse-email.pipe';
import { ParseIdPipe } from '../../../common/pipes/parse-id.pipe';
import { CreateInvitationsDto } from '../../invitations/dtos/create-invitations.dto';
import { CreateSeriesDto } from './dtos/create-series.dto';
import { OccurrencesQueryDto, SeriesQueryDto } from './dtos/series-query.dto';
import { UpdateSeriesDto } from './dtos/update-series.dto';
import { SeriesService } from './series.service';

@Controller('series')
export class SeriesController {
  constructor(private readonly seriesService: SeriesService) {}

  @Post()
  @Auth(...ALL_ROLES)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSeriesDto) {
    return this.seriesService.create(user.id, dto);
  }

  @Get()
  @Auth()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: SeriesQueryDto) {
    const { page, limit, status } = query;

    return this.seriesService.list(user.id, { page, limit }, status);
  }

  @Get(':id')
  @Auth()
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.seriesService.get(user.id, id);
  }

  @Patch(':id')
  @Auth(...ALL_ROLES)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateSeriesDto,
  ) {
    return this.seriesService.update(user.id, id, dto);
  }

  @Post(':id/cancel')
  @Auth()
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.seriesService.cancel(user.id, id);
  }

  @Get(':id/occurrences')
  @Auth()
  occurrences(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: OccurrencesQueryDto,
  ) {
    const { page, limit, status } = query;

    return this.seriesService.occurrences(user.id, id, { page, limit }, status);
  }

  @Post(':id/invitations')
  @Auth(...ALL_ROLES)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: CreateInvitationsDto,
  ) {
    return this.seriesService.invite(user.id, id, dto);
  }

  @Delete(':id/invitations/:email')
  @Auth()
  revokeInvitee(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('email', ParseEmailPipe) email: string,
  ) {
    return this.seriesService.revokeInvitee(user.id, id, email);
  }
}
