import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { SeriesMessages } from './../constants/messages.constant';

@Injectable()
export class ParseEmailPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';

    if (!email || email.length > 254 || !isEmail(email)) {
      throw new BadRequestException(SeriesMessages.INVALID_EMAIL);
    }

    return email;
  }
}
