import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { SendEmailProcessor } from './send-email.processor';
import { SendEmailProducer } from './send-email.producer';
import { SEND_EMAIL_QUEUE } from './send-email.queue';

@Module({
  imports: [BullModule.registerQueue({ name: SEND_EMAIL_QUEUE }), MailModule],
  providers: [SendEmailProducer, SendEmailProcessor],
  exports: [SendEmailProducer],
})
export class SendEmailModule {}
