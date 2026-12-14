import { Controller, Get, Param } from '@nestjs/common';
import { Auth } from '../../common/decorators/auth.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { ReactionsService } from './reactions.service';

@Controller('meetings')
export class ReactionsController {
  constructor(private readonly reactionsService: ReactionsService) {}

  @Get(':id/reactions/summary')
  @Auth()
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.reactionsService.summary(user.id, id);
  }
}
