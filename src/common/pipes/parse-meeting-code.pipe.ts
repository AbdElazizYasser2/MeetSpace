import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { MeetingMessages } from '../../common/constants/messages.constant';
import { MEETING_CODE_PATTERN } from './../../modules/meetings/helpers/meetings.constants';

@Injectable()
export class ParseMeetingCodePipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const code = typeof value === 'string' ? value.trim().toLowerCase() : '';

    if (!MEETING_CODE_PATTERN.test(code)) {
      throw new BadRequestException(MeetingMessages.INVALID_CODE);
    }

    return code;
  }
}
