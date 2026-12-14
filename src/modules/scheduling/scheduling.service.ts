import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SERIES_STATUS } from '../../common/constants/series.constant';
import { SeriesRepository } from './series/series.repository';
import { SeriesService } from './series/series.service';
import { SchedulingCalendarService } from './services/scheduling-calendar.service';
import { SchedulingNotificationsService } from './services/scheduling-notifications.service';

const MAX_ROUNDS = 20;

@Injectable()
export class SchedulingService {
  constructor(
    private readonly calendar: SchedulingCalendarService,
    private readonly series: SeriesService,
    private readonly seriesRepository: SeriesRepository,
    private readonly notifications: SchedulingNotificationsService,
  ) {}

  calendarFile(userId: string, meetingId: string) {
    return this.calendar.build(userId, meetingId);
  }

  async cancelHostedSeries(hostId: string): Promise<number> {
    let cancelled = 0;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const page = await this.series.list(
        hostId,
        { page: 1, limit: 100 },
        SERIES_STATUS.ACTIVE,
      );

      if (page.items.length === 0) {
        break;
      }

      for (const item of page.items) {
        try {
          await this.series.cancel(hostId, item.id);
          cancelled++;
        } catch (error) {
          if (
            !(error instanceof ConflictException) &&
            !(error instanceof NotFoundException)
          ) {
            throw error;
          }
        }
      }
    }

    return cancelled;
  }

  flushNotifications() {
    return this.notifications.run();
  }

  removeSeriesInvitee(email: string) {
    return this.seriesRepository.removeInviteeEverywhere(email);
  }

  clearHostedSeriesDescriptions(hostId: string) {
    return this.seriesRepository.clearDescriptions(hostId);
  }
}
