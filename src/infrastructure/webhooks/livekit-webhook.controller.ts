import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { LivekitWebhookService } from './services/livekit-webhook.service';

@Controller('webhooks')
@SkipThrottle()
export class LivekitWebhookController {
  constructor(private readonly webhook: LivekitWebhookService) {}

  @Post('livekit')
  @HttpCode(HttpStatus.OK)
  async handle(@Req() req: Request): Promise<{ received: true }> {
    const body: unknown = req.body;

    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new BadRequestException('Webhook body must be raw and not empty');
    }

    await this.webhook.handle(body.toString('utf8'), req.headers.authorization);

    return { received: true };
  }
}
