import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { SchedulingMessages } from '../../../common/constants/messages.constant';
import { InvitationsService } from '../../invitations/invitations.service';
import { MeetingsService } from '../../meetings/meetings.service';
import { buildMeetingIcs } from '../helpers/ics';
import { SchedulingRepository } from '../scheduling.repository';

@Injectable()
export class SchedulingCalendarService {
  private readonly baseUrl: string | null;

  constructor(
    private readonly meetingsService: MeetingsService,
    private readonly invitationsService: InvitationsService,
    private readonly repository: SchedulingRepository,
    config: ConfigService,
  ) {
    this.baseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  async build(userId: string, meetingId: string): Promise<string> {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (
      !meeting ||
      (meeting.hostId !== userId &&
        !(await this.invitationsService.isInvited(meetingId, userId)))
    ) {
      throw new NotFoundException(SchedulingMessages.MEETING_NOT_FOUND);
    }

    if (
      meeting.status !== MEETING_STATUS.SCHEDULED &&
      meeting.status !== MEETING_STATUS.LIVE
    ) {
      throw new NotFoundException(SchedulingMessages.NOT_AVAILABLE);
    }

    if (!meeting.scheduledStartAt || !meeting.scheduledEndAt) {
      throw new ConflictException(SchedulingMessages.NO_SCHEDULE);
    }

    const host = await this.repository.findHost(meeting.hostId);

    return buildMeetingIcs({
      uid: meeting._id,
      title: meeting.title,
      start: meeting.scheduledStartAt,
      end: meeting.scheduledEndAt,
      joinUrl: this.baseUrl ? `${this.baseUrl}/join/${meeting.code}` : null,
      hostName: host ? `${host.firstName} ${host.lastName}` : 'the host',
      sequence: meeting.scheduleVersion ?? 0,
    });
  }
}
