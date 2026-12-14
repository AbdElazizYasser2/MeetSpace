import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { HistoryMessages } from '../../../common/constants/messages.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { Participant } from '../../participants/schemas/participant.schema';
import { EXPORT_LIMIT } from '../helpers/history.constants';
import {
  attendanceFilename,
  buildAttendanceCsv,
  toAttendanceItem,
} from '../helpers/history.utils';
import { MeetingHistoryRepository } from '../meeting-history.repository';

@Injectable()
export class HistoryAttendanceService {
  constructor(private readonly repository: MeetingHistoryRepository) {}

  async report(
    hostId: string,
    meetingId: string,
    pagination: PaginationParams,
  ) {
    await this.hostMeeting(hostId, meetingId);

    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findAttendance(meetingId, skip, take),
      this.repository.countAttendance(meetingId),
    ]);

    return buildPaginatedResult(await this.toItems(items), total, pagination);
  }

  async exportCsv(
    hostId: string,
    meetingId: string,
  ): Promise<{ filename: string; csv: string }> {
    const meeting = await this.hostMeeting(hostId, meetingId);
    const rows = await this.repository.findAttendance(
      meetingId,
      0,
      EXPORT_LIMIT,
    );

    return {
      filename: attendanceFilename(
        meeting.title,
        meeting.endedAt ?? meeting.createdAt,
      ),
      csv: buildAttendanceCsv(await this.toItems(rows)),
    };
  }

  private async toItems(participants: Participant[]) {
    const names = await this.repository.userNames([
      ...new Set(participants.map((participant) => participant.userId)),
    ]);

    return participants.map((participant) =>
      toAttendanceItem(participant, names.get(participant.userId) ?? 'Unknown'),
    );
  }

  private async hostMeeting(
    hostId: string,
    meetingId: string,
  ): Promise<Meeting> {
    const meeting = await this.repository.findMeeting(meetingId);

    if (!meeting || meeting.hostId !== hostId) {
      throw new NotFoundException(HistoryMessages.NOT_FOUND);
    }

    if (meeting.status !== MEETING_STATUS.ENDED) {
      throw new ConflictException(HistoryMessages.NOT_ENDED);
    }

    return meeting;
  }
}
