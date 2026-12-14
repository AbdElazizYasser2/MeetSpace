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
import { ParseMeetingCodePipe } from '../../common/pipes/parse-meeting-code.pipe';
import { ParticipantsQueryDto } from './dtos/participants-query.dto';
import { SetParticipantRoleDto } from './dtos/set-participant-role.dto';
import { ParticipantsService } from './participants.service';

@Controller('meetings')
export class ParticipantsController {
  constructor(private readonly participantsService: ParticipantsService) {}

  @Post('code/:code/join')
  @Auth(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  join(
    @CurrentUser() user: AuthenticatedUser,
    @Param('code', ParseMeetingCodePipe) code: string,
  ) {
    return this.participantsService.join(user.id, code);
  }

  @Post(':id/token')
  @Auth(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { ttl: 60_000, limit: 20 } })
  token(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.participantsService.getToken(user.id, id);
  }

  @Get(':id/participants/me')
  @Auth()
  @Throttle({
    short: { ttl: 1_000, limit: 10 },
    medium: { ttl: 10_000, limit: 100 },
    long: { ttl: 60_000, limit: 1_000 },
  })
  me(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.participantsService.me(user.id, id);
  }

  @Post(':id/leave')
  @Auth()
  @HttpCode(HttpStatus.OK)
  async leave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return { message: await this.participantsService.leave(user.id, id) };
  }

  @Get(':id/moderators')
  @Auth()
  moderators(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.participantsService.moderators(user.id, id);
  }

  @Get(':id/participants')
  @Auth()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Query() query: ParticipantsQueryDto,
  ) {
    const { page, limit, status } = query;

    return this.participantsService.list(user.id, id, { page, limit }, status);
  }

  @Post(':id/participants/admit-all')
  @Auth()
  @HttpCode(HttpStatus.OK)
  admitAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.participantsService.admitAll(user.id, id);
  }

  @Post(':id/participants/:participantId/admit')
  @Auth()
  @HttpCode(HttpStatus.OK)
  admit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('participantId', ParseIdPipe) participantId: string,
  ) {
    return this.participantsService.admit(user.id, id, participantId);
  }

  @Post(':id/participants/:participantId/deny')
  @Auth()
  @HttpCode(HttpStatus.OK)
  deny(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('participantId', ParseIdPipe) participantId: string,
  ) {
    return this.participantsService.deny(user.id, id, participantId);
  }

  @Post(':id/participants/:participantId/remove')
  @Auth()
  @HttpCode(HttpStatus.OK)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('participantId', ParseIdPipe) participantId: string,
  ) {
    return this.participantsService.remove(user.id, id, participantId);
  }

  @Patch(':id/participants/:participantId/role')
  @Auth()
  setRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Param('participantId', ParseIdPipe) participantId: string,
    @Body() dto: SetParticipantRoleDto,
  ) {
    return this.participantsService.setRole(
      user.id,
      id,
      participantId,
      dto.role,
    );
  }
}
