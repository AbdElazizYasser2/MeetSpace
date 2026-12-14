import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { USER_ROLE } from '../../common/constants/users.constant';
import { Auth } from '../../common/decorators/auth.decorator';
import { HealthService } from './health.service';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  liveness() {
    return this.health.liveness();
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const { ready, body } = await this.health.readiness();

    if (!ready) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    res.setHeader('Cache-Control', 'no-store');

    return body;
  }

  @Get('details')
  @Auth(USER_ROLE.ADMIN)
  details() {
    return this.health.details();
  }
}
