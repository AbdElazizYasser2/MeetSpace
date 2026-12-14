import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SeriesMessages } from '../../../../common/constants/messages.constant';
import {
  RECURRENCE_FREQUENCY,
  SERIES_STATUS,
} from '../../../../common/constants/series.constant';
import {
  compact,
  toSettingsSet,
} from '../../../meetings/helpers/meetings.utils';
import { SchedulingMailService } from '../../services/scheduling-mail.service';
import { CreateSeriesDto, RecurrenceDto } from '../dtos/create-series.dto';
import { UpdateSeriesDto } from '../dtos/update-series.dto';
import type { RecurrenceRule } from '../helpers/recurrence';
import {
  addDays,
  dayNumber,
  isValidDate,
  isValidZone,
  localToday,
  occurrenceDates,
  toInstant,
  weekdayOf,
} from '../helpers/recurrence';
import {
  MAX_ACTIVE_SERIES_PER_HOST,
  MAX_SERIES_SPAN_DAYS,
  MAX_START_ADVANCE_DAYS,
  START_TOLERANCE_MS,
} from '../helpers/series.constants';
import { summaryOf, toSeriesView } from '../helpers/series.utils';
import type { MeetingSeries } from '../schemas/series.schema';
import { SeriesRepository } from '../series.repository';
import { SeriesGenerationService } from './series-generation.service';

@Injectable()
export class SeriesManagementService {
  private readonly logger = new Logger(SeriesManagementService.name);

  constructor(
    private readonly repository: SeriesRepository,
    private readonly generation: SeriesGenerationService,
    private readonly mail: SchedulingMailService,
  ) {}

  async create(hostId: string, dto: CreateSeriesDto) {
    const host = await this.repository.findHost(hostId);

    if (!host) {
      throw new NotFoundException(SeriesMessages.NOT_FOUND);
    }

    const timezone = dto.timezone ?? host.timezone;

    if (!isValidZone(timezone)) {
      throw new BadRequestException(SeriesMessages.INVALID_TIMEZONE);
    }

    if (!isValidDate(dto.startDate)) {
      throw new BadRequestException(SeriesMessages.INVALID_DATE);
    }

    const rule = this.buildRule(dto.recurrence, dto.startDate);

    const first = occurrenceDates(
      rule,
      dto.startDate,
      dto.startDate,
      rule.until ?? addDays(dto.startDate, MAX_SERIES_SPAN_DAYS),
      1,
    )[0];

    if (!first) {
      throw new BadRequestException(SeriesMessages.NO_OCCURRENCES);
    }

    const firstStart = toInstant(first, dto.startTime, timezone);

    if (!firstStart || firstStart.getTime() < Date.now() - START_TOLERANCE_MS) {
      throw new BadRequestException(SeriesMessages.START_IN_PAST);
    }

    if (
      dayNumber(first) - dayNumber(localToday(timezone)) >
      MAX_START_ADVANCE_DAYS
    ) {
      throw new BadRequestException(SeriesMessages.START_TOO_FAR);
    }

    if (
      (await this.repository.countActive(hostId)) >= MAX_ACTIVE_SERIES_PER_HOST
    ) {
      throw new ConflictException(SeriesMessages.TOO_MANY_ACTIVE);
    }

    const series = await this.repository.createSeries({
      hostId,
      title: dto.title,
      description: dto.description?.trim() || null,
      timezone,
      startDate: dto.startDate,
      startTime: dto.startTime,
      durationMinutes: dto.durationMinutes,
      recurrence: {
        frequency: rule.frequency,
        interval: rule.interval,
        daysOfWeek: rule.daysOfWeek,
        until: rule.until,
        count: dto.recurrence.count ?? null,
      },
      settings: compact(dto.settings),
    });

    try {
      await this.generation.generate(series);
    } catch (err) {
      this.logger.error(`Initial generation failed for ${series._id}`, err);
    }

    return toSeriesView((await this.repository.findById(series._id)) ?? series);
  }

  async update(hostId: string, id: string, dto: UpdateSeriesDto) {
    const set: Record<string, unknown> = {};
    const futureSet: Record<string, unknown> = {};

    if (dto.title != null) {
      set.title = dto.title;
      futureSet.title = dto.title;
    }

    if (dto.description !== undefined) {
      const description = dto.description?.trim() || null;
      set.description = description;
      futureSet.description = description;
    }

    const settingsSet = toSettingsSet(dto.settings);
    Object.assign(set, settingsSet);
    Object.assign(futureSet, settingsSet);

    if (dto.startTime !== undefined) {
      set.startTime = dto.startTime;
    }

    if (dto.durationMinutes !== undefined) {
      set.durationMinutes = dto.durationMinutes;
    }

    if (Object.keys(set).length === 0) {
      throw new BadRequestException(SeriesMessages.NOTHING_TO_UPDATE);
    }

    const updated = await this.repository.updateGuarded(id, hostId, set);

    if (!updated) {
      throw await this.explainInactive(id, hostId);
    }

    if (Object.keys(futureSet).length > 0) {
      await this.repository.applyToFuture(id, new Date(), futureSet);
    }

    const timeChanged =
      dto.startTime !== undefined || dto.durationMinutes !== undefined;

    if (timeChanged && (await this.generation.realign(updated)) > 0) {
      await this.notifyRescheduled(updated);
    }

    return toSeriesView((await this.repository.findById(id)) ?? updated);
  }

  async cancel(hostId: string, id: string) {
    const cancelled = await this.repository.cancelSeries(id, hostId);

    if (!cancelled) {
      const current = await this.repository.findForHost(id, hostId);

      if (!current) {
        throw new NotFoundException(SeriesMessages.NOT_FOUND);
      }

      if (current.status === SERIES_STATUS.CANCELLED) {
        await this.repository.cancelFutureOccurrences(id);

        return toSeriesView(current);
      }

      throw new ConflictException(SeriesMessages.NOT_ACTIVE);
    }

    await this.repository.cancelFutureOccurrences(id);
    await this.notifyCancelled(cancelled);

    return toSeriesView(cancelled);
  }

  private buildRule(dto: RecurrenceDto, startDate: string): RecurrenceRule {
    const interval = dto.interval ?? 1;

    if (
      dto.frequency !== RECURRENCE_FREQUENCY.WEEKLY &&
      dto.daysOfWeek?.length
    ) {
      throw new BadRequestException(SeriesMessages.DAYS_ONLY_WEEKLY);
    }

    if (dto.until && dto.count) {
      throw new BadRequestException(SeriesMessages.UNTIL_AND_COUNT);
    }

    const daysOfWeek =
      dto.frequency === RECURRENCE_FREQUENCY.WEEKLY
        ? [...new Set(dto.daysOfWeek ?? [weekdayOf(startDate)])].sort(
            (a, b) => a - b,
          )
        : [];

    let until: string | null = null;

    if (dto.until) {
      if (!isValidDate(dto.until)) {
        throw new BadRequestException(SeriesMessages.INVALID_DATE);
      }

      if (dto.until < startDate) {
        throw new BadRequestException(SeriesMessages.UNTIL_BEFORE_START);
      }

      if (dayNumber(dto.until) - dayNumber(startDate) > MAX_SERIES_SPAN_DAYS) {
        throw new BadRequestException(SeriesMessages.UNTIL_TOO_FAR);
      }

      until = dto.until;
    } else if (dto.count) {
      const dates = occurrenceDates(
        { frequency: dto.frequency, interval, daysOfWeek, until: null },
        startDate,
        startDate,
        addDays(startDate, MAX_SERIES_SPAN_DAYS),
        dto.count,
      );

      if (dates.length < dto.count) {
        throw new BadRequestException(SeriesMessages.UNTIL_TOO_FAR);
      }

      until = dates[dates.length - 1];
    }

    return { frequency: dto.frequency, interval, daysOfWeek, until };
  }

  private async explainInactive(
    id: string,
    hostId: string,
  ): Promise<HttpException> {
    const current = await this.repository.findForHost(id, hostId);

    return current
      ? new ConflictException(SeriesMessages.NOT_ACTIVE)
      : new NotFoundException(SeriesMessages.NOT_FOUND);
  }

  private async notifyRescheduled(series: MeetingSeries): Promise<void> {
    if ((series.invitees?.length ?? 0) === 0) {
      return;
    }

    const host = await this.repository.findHost(series.hostId);
    const next = (
      await this.repository.findFutureOccurrences(series._id, new Date())
    )[0];

    if (!host) {
      return;
    }

    for (const invitee of series.invitees) {
      await this.mail.sendSeriesRescheduled(invitee.email, {
        hostName: `${host.firstName} ${host.lastName}`,
        title: series.title,
        summary: summaryOf(series),
        nextStartsAt: next?.scheduledStartAt ?? null,
        timezone: series.timezone,
        nextCode: next?.code ?? null,
      });
    }
  }

  private async notifyCancelled(series: MeetingSeries): Promise<void> {
    if ((series.invitees?.length ?? 0) === 0) {
      return;
    }

    const host = await this.repository.findHost(series.hostId);

    if (!host) {
      return;
    }

    for (const invitee of series.invitees) {
      await this.mail.sendSeriesCancelled(invitee.email, {
        hostName: `${host.firstName} ${host.lastName}`,
        title: series.title,
        summary: summaryOf(series),
      });
    }
  }
}
