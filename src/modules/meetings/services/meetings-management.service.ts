import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { ACTIVITY_ACTION } from '../../../common/constants/activity.constant';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { MeetingMessages } from '../../../common/constants/messages.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { ActivityRecorderService } from '../../activity-logs/activity-recorder.service';

import { CreateMeetingDto } from '../dtos/create-meeting.dto';
import { UpdateMeetingDto } from '../dtos/update-meeting.dto';
import { MAX_ACTIVE_MEETINGS_PER_HOST } from '../helpers/meetings.constants';
import { resolveSchedule } from '../helpers/meetings.schedule';
import { compact, toSettingsSet } from '../helpers/meetings.utils';
import { MeetingsRepository } from '../meetings.repository';

@Injectable()
export class MeetingsManagementService {
  constructor(
    private readonly meetingsRepository: MeetingsRepository,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityRecorderService,
  ) {}

  async create(hostId: string, dto: CreateMeetingDto) {
    const schedule = resolveSchedule({
      start: dto.scheduledStartAt,
      end: dto.scheduledEndAt,
    });

    if (
      (await this.meetingsRepository.countActiveByHost(hostId)) >=
      MAX_ACTIVE_MEETINGS_PER_HOST
    ) {
      throw new ConflictException(MeetingMessages.TOO_MANY_ACTIVE);
    }

    return this.meetingsRepository.createWithUniqueCode({
      hostId,
      title: dto.title,
      description: dto.description?.trim() || null,
      scheduledStartAt: schedule.start,
      scheduledEndAt: schedule.end,
      settings: compact(dto.settings),
    });
  }

  async update(hostId: string, id: string, dto: UpdateMeetingDto) {
    const current = await this.meetingsRepository.findForHost(id, hostId);

    if (!current) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    if (
      current.status !== MEETING_STATUS.SCHEDULED &&
      current.status !== MEETING_STATUS.LIVE
    ) {
      throw new ConflictException(MeetingMessages.NOT_EDITABLE);
    }

    const touchesSchedule =
      dto.scheduledStartAt !== undefined || dto.scheduledEndAt !== undefined;

    const touchesCapacity = dto.settings?.maxParticipants != null;

    if (
      current.status === MEETING_STATUS.LIVE &&
      (touchesSchedule || touchesCapacity)
    ) {
      throw new ConflictException(MeetingMessages.LIVE_LOCKED);
    }

    const set: Record<string, unknown> = {};
    let inc: Record<string, number> | undefined;

    if (dto.title != null) {
      set.title = dto.title;
    }

    if (dto.description !== undefined) {
      set.description = dto.description?.trim() || null;
    }

    if (touchesSchedule) {
      const schedule = resolveSchedule(
        {
          start: dto.scheduledStartAt,
          end: dto.scheduledEndAt,
        },
        {
          start: current.scheduledStartAt,
          end: current.scheduledEndAt,
        },
      );

      set.scheduledStartAt = schedule.start;
      set.scheduledEndAt = schedule.end;

      const changed =
        (schedule.start?.getTime() ?? null) !==
          (current.scheduledStartAt?.getTime() ?? null) ||
        (schedule.end?.getTime() ?? null) !==
          (current.scheduledEndAt?.getTime() ?? null);

      if (changed) {
        set.scheduleChangedAt = new Date();
        set.hostReminderSentAt = null;
        inc = { scheduleVersion: 1 };
      }
    }

    Object.assign(set, toSettingsSet(dto.settings));

    if (Object.keys(set).length === 0) {
      throw new BadRequestException(MeetingMessages.NOTHING_TO_UPDATE);
    }

    if (
      current.seriesId &&
      (touchesSchedule || dto.title != null || dto.description !== undefined)
    ) {
      set.seriesException = true;
    }

    const allowed: MeetingStatus[] =
      touchesSchedule || touchesCapacity
        ? [MEETING_STATUS.SCHEDULED]
        : [MEETING_STATUS.SCHEDULED, MEETING_STATUS.LIVE];

    const updated = await this.meetingsRepository.updateGuarded(
      id,
      hostId,
      allowed,
      set,
      inc,
    );

    if (!updated) {
      throw new ConflictException(MeetingMessages.STATE_CHANGED);
    }

    if (
      dto.settings?.chatEnabled !== undefined ||
      dto.settings?.waitingRoomEnabled !== undefined ||
      dto.settings?.recordingAllowed !== undefined
    ) {
      this.events.emit({
        type: 'meeting.settings.changed',
        meetingId: id,
        actorId: hostId,
        chatEnabled: updated.settings.chatEnabled,
        waitingRoomEnabled: updated.settings.waitingRoomEnabled,
        recordingAllowed: updated.settings.recordingAllowed,
      });
    }

    return updated;
  }

  async cancel(hostId: string, id: string) {
    const current = await this.meetingsRepository.findForHost(id, hostId);

    if (!current) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    if (current.status === MEETING_STATUS.CANCELLED) {
      return current;
    }

    if (current.status !== MEETING_STATUS.SCHEDULED) {
      throw new ConflictException(MeetingMessages.INVALID_STATUS);
    }

    const cancelled = await this.meetingsRepository.transition(
      id,
      hostId,
      MEETING_STATUS.SCHEDULED,
      {
        status: MEETING_STATUS.CANCELLED,
        cancelledAt: new Date(),
      },
    );

    if (!cancelled) {
      throw new ConflictException(MeetingMessages.STATE_CHANGED);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.MEETING_CANCELLED,
      actorId: hostId,
      meetingId: id,
    });

    return cancelled;
  }

  clearDescriptions(hostId: string) {
    return this.meetingsRepository.clearDescriptionsByHost(hostId);
  }

  async cancelByAdmin(adminId: string, id: string) {
    const current = await this.meetingsRepository.findById(id);

    if (!current) {
      throw new NotFoundException(MeetingMessages.NOT_FOUND);
    }

    if (current.status === MEETING_STATUS.CANCELLED) {
      return current;
    }

    if (current.status !== MEETING_STATUS.SCHEDULED) {
      throw new ConflictException(MeetingMessages.INVALID_STATUS);
    }

    const cancelled = await this.meetingsRepository.transition(
      id,
      null,
      MEETING_STATUS.SCHEDULED,
      { status: MEETING_STATUS.CANCELLED, cancelledAt: new Date() },
    );

    if (!cancelled) {
      throw new ConflictException(MeetingMessages.STATE_CHANGED);
    }

    await this.activity.record({
      action: ACTIVITY_ACTION.MEETING_CANCELLED,
      actorId: adminId,
      meetingId: id,
      metadata: { by: 'ADMIN', hostId: current.hostId },
    });

    return cancelled;
  }
}
