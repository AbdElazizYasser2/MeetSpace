import { Injectable, Logger } from '@nestjs/common';
import { SERIES_STATUS } from '../../../../common/constants/series.constant';
import { USER_STATUS } from '../../../../common/constants/users.constant';
import type { Meeting } from '../../../meetings/schemas/meeting.schema';
import {
  addDays,
  localToday,
  occurrenceDates,
  toInstant,
} from '../helpers/recurrence';
import {
  COMPLETION_BATCH_SIZE,
  HORIZON_DAYS,
  MAX_OCCURRENCES_PER_RUN,
  SERIES_BATCH_SIZE,
} from '../helpers/series.constants';
import { ruleOf } from '../helpers/series.utils';
import type { MeetingSeries } from '../schemas/series.schema';
import { SeriesRepository } from '../series.repository';

@Injectable()
export class SeriesGenerationService {
  private readonly logger = new Logger(SeriesGenerationService.name);

  constructor(private readonly repository: SeriesRepository) {}

  async run(): Promise<void> {
    const list = await this.repository.findToGenerate(SERIES_BATCH_SIZE);

    for (const series of list) {
      try {
        await this.generate(series);
      } catch (err) {
        this.logger.error(`Failed to generate series ${series._id}`, err);
      }
    }
  }

  async completeFinished(): Promise<number> {
    const ids = await this.repository.findCompletableIds(COMPLETION_BATCH_SIZE);
    let completed = 0;

    for (const id of ids) {
      if ((await this.repository.countOpenOccurrences(id)) === 0) {
        await this.repository.markCompleted(id);
        completed++;
      }
    }

    return completed;
  }

  async generate(series: MeetingSeries): Promise<number> {
    const host = await this.repository.findHost(series.hostId);

    if (!host || host.status !== USER_STATUS.ACTIVE) {
      return 0;
    }

    const today = localToday(series.timezone);
    const horizon = addDays(today, HORIZON_DAYS);
    const next = series.generatedThrough
      ? addDays(series.generatedThrough, 1)
      : series.startDate;
    const from = next > today ? next : today;

    if (from > horizon) {
      return 0;
    }

    const rule = ruleOf(series);
    const dates = occurrenceDates(
      rule,
      series.startDate,
      from,
      horizon,
      MAX_OCCURRENCES_PER_RUN,
    );
    const capped = dates.length >= MAX_OCCURRENCES_PER_RUN;
    const through = capped ? dates[dates.length - 1] : horizon;
    const complete = Boolean(rule.until) && through >= (rule.until as string);

    const existing = await this.repository.existingOccurrenceDates(
      series._id,
      dates,
    );
    const invitees = await this.repository.resolveInvitees(
      series.invitees ?? [],
    );
    const created: Meeting[] = [];

    for (const date of dates) {
      if (existing.has(date)) {
        continue;
      }

      const start = toInstant(date, series.startTime, series.timezone);

      if (!start || start.getTime() <= Date.now()) {
        continue;
      }

      const meeting = await this.repository.insertOccurrence({
        hostId: series.hostId,
        title: series.title,
        description: series.description,
        scheduledStartAt: start,
        scheduledEndAt: new Date(
          start.getTime() + series.durationMinutes * 60_000,
        ),
        settings: { ...series.settings },
        seriesId: series._id,
        occurrenceDate: date,
      });

      if (!meeting) {
        continue;
      }

      created.push(meeting);
      await this.repository.copyInviteesToMeeting(
        meeting._id,
        series.hostId,
        invitees,
      );
    }

    await this.repository.setGeneratedThrough(series._id, through, complete);
    await this.reconcileAfterGeneration(series, created);

    return created.length;
  }

  async realign(series: MeetingSeries): Promise<number> {
    const now = new Date();
    const future = await this.repository.findFutureOccurrences(series._id, now);
    let changed = 0;

    for (const meeting of future) {
      if (meeting.seriesException || !meeting.occurrenceDate) {
        continue;
      }

      const start = toInstant(
        meeting.occurrenceDate,
        series.startTime,
        series.timezone,
      );

      if (!start) {
        continue;
      }

      const end = new Date(start.getTime() + series.durationMinutes * 60_000);

      if (
        start.getTime() === meeting.scheduledStartAt?.getTime() &&
        end.getTime() === meeting.scheduledEndAt?.getTime()
      ) {
        continue;
      }

      await this.repository.shiftOccurrence(meeting._id, start, end);
      changed++;
    }

    return changed;
  }

  private async reconcileAfterGeneration(
    series: MeetingSeries,
    created: Meeting[],
  ): Promise<void> {
    const current = await this.repository.findById(series._id);

    if (!current || current.status !== SERIES_STATUS.ACTIVE) {
      await this.repository.cancelFutureOccurrences(series._id);
      return;
    }

    if (current.version !== series.version) {
      await this.realign(current);
    }

    if (
      created.length > 0 &&
      (current.invitees?.length ?? 0) !== (series.invitees?.length ?? 0)
    ) {
      const invitees = await this.repository.resolveInvitees(
        current.invitees ?? [],
      );

      for (const meeting of created) {
        await this.repository.copyInviteesToMeeting(
          meeting._id,
          series.hostId,
          invitees,
        );
      }
    }
  }
}
