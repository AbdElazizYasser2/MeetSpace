import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { SchedulingService } from './scheduling.service';

@Controller('meetings')
export class SchedulingController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Get(':id/calendar')
  @Auth()
  async calendar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ics = await this.schedulingService.calendarFile(user.id, id);

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="meeting.ics"');

    return ics;
  }
}
