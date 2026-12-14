import {
  Body,
  Controller,
  Delete,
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
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { CreateInvitationsDto } from './dtos/create-invitations.dto';
import { InvitationsQueryDto } from './dtos/invitations-query.dto';
import { InvitationsService } from './invitations.service';

@Controller()
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post('meetings/:meetingId/invitations')
  @Auth(...ALL_ROLES)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('meetingId', ParseIdPipe) meetingId: string,
    @Body() dto: CreateInvitationsDto,
  ) {
    return this.invitationsService.create(user.id, meetingId, dto);
  }

  @Get('meetings/:meetingId/invitations')
  @Auth()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('meetingId', ParseIdPipe) meetingId: string,
    @Query() query: InvitationsQueryDto,
  ) {
    const { page, limit, status } = query;

    return this.invitationsService.list(
      user.id,
      meetingId,
      { page, limit },
      status,
    );
  }

  @Delete('meetings/:meetingId/invitations/:invitationId')
  @Auth()
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('meetingId', ParseIdPipe) meetingId: string,
    @Param('invitationId', ParseIdPipe) invitationId: string,
  ) {
    return this.invitationsService.revoke(user.id, meetingId, invitationId);
  }

  @Post('meetings/:meetingId/invitations/:invitationId/resend')
  @Auth(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  resend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('meetingId', ParseIdPipe) meetingId: string,
    @Param('invitationId', ParseIdPipe) invitationId: string,
  ) {
    return this.invitationsService.resend(user.id, meetingId, invitationId);
  }

  @Get('invitations/mine')
  @Auth()
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.invitationsService.mine(user.id);
  }
}
