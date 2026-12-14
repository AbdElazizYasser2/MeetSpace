import { Injectable, Logger } from '@nestjs/common';
import { MeetingsService } from '../../../modules/meetings/meetings.service';
import { ParticipantsService } from '../../../modules/participants/participants.service';
import {
  RECONCILE_BATCH,
  RECONCILE_WINDOW_MS,
} from '../helpers/webhooks.constants';

@Injectable()
export class LivekitReconcileService {
  private readonly logger = new Logger(LivekitReconcileService.name);

  constructor(
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
  ) {}

  async reconcile(): Promise<number> {
    const ended = await this.meetingsService.findRecentlyEnded(
      new Date(Date.now() - RECONCILE_WINDOW_MS),
      RECONCILE_BATCH,
    );

    if (ended.length === 0) {
      return 0;
    }

    const endedAtById = new Map(ended.map((m) => [m._id, m.endedAt]));
    const openIds = await this.participantsService.findMeetingIdsWithOpenState([
      ...endedAtById.keys(),
    ]);

    let closed = 0;

    for (const meetingId of openIds) {
      try {
        await this.participantsService.closeMeeting(
          meetingId,
          endedAtById.get(meetingId) ?? new Date(),
        );
        closed++;
      } catch (err) {
        this.logger.error(`Failed to reconcile meeting ${meetingId}`, err);
      }
    }

    if (closed > 0) {
      this.logger.log(
        `Reconciled ${closed} ended meetings with open participants`,
      );
    }

    return closed;
  }
}
