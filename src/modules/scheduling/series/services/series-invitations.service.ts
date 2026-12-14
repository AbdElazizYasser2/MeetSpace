import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SeriesMessages } from '../../../../common/constants/messages.constant';
import { SERIES_STATUS } from '../../../../common/constants/series.constant';
import { CreateInvitationsDto } from '../../../invitations/dtos/create-invitations.dto';
import type { InviteResult } from '../../../invitations/helpers/invitations.types';
import { normalizeEmails } from '../../../invitations/helpers/invitations.utils';
import { SchedulingMailService } from '../../services/scheduling-mail.service';
import { MAX_SERIES_INVITEES } from '../helpers/series.constants';
import { summaryOf } from '../helpers/series.utils';
import type { MeetingSeries } from '../schemas/series.schema';
import { SeriesRepository } from '../series.repository';

@Injectable()
export class SeriesInvitationsService {
  constructor(
    private readonly repository: SeriesRepository,
    private readonly mail: SchedulingMailService,
  ) {}

  async invite(hostId: string, seriesId: string, dto: CreateInvitationsDto) {
    const series = await this.loadActive(hostId, seriesId);
    const host = await this.repository.findHost(hostId);

    if (!host?.emailVerifiedAt) {
      throw new ForbiddenException(SeriesMessages.HOST_EMAIL_NOT_VERIFIED);
    }

    const hostEmail = host.email.toLowerCase();
    const emails = normalizeEmails(dto.emails);

    const message = dto.message?.trim() || null;
    const known = new Set((series.invitees ?? []).map((i) => i.email));

    const userIds = await this.repository.findUserIdsByEmails(emails);
    const upcoming = await this.repository.findFutureOccurrences(
      seriesId,
      new Date(),
    );
    const next = upcoming[0] ?? null;
    const results: InviteResult[] = [];

    for (const email of emails) {
      if (email === hostEmail) {
        results.push({ email, result: 'SELF', emailQueued: false });
        continue;
      }

      if (known.has(email)) {
        results.push({ email, result: 'ALREADY_INVITED', emailQueued: false });
        continue;
      }

      const added = await this.repository.addInvitee(
        seriesId,
        hostId,
        { email, message },
        MAX_SERIES_INVITEES,
      );

      if (!added) {
        const current = await this.loadActive(hostId, seriesId);

        if ((current.invitees ?? []).some((i) => i.email === email)) {
          results.push({
            email,
            result: 'ALREADY_INVITED',
            emailQueued: false,
          });
          continue;
        }

        throw new ConflictException(SeriesMessages.TOO_MANY_INVITEES);
      }

      await this.repository.copyInviteeToMeetings(
        upcoming.map((meeting) => ({
          _id: meeting._id,
          scheduleVersion: meeting.scheduleVersion ?? 0,
        })),
        hostId,
        { email, userId: userIds.get(email) ?? null, message },
      );

      const emailQueued = await this.mail.sendSeriesInvitation(email, {
        hostName: `${host.firstName} ${host.lastName}`,
        title: series.title,
        summary: summaryOf(series),
        message,
        nextStartsAt: next?.scheduledStartAt ?? null,
        timezone: series.timezone,
        nextCode: next?.code ?? null,
      });

      results.push({ email, result: 'INVITED', emailQueued });
    }

    return { results };
  }

  // idempotent: مدعو مش موجود بيرجع revoked: false
  async revoke(hostId: string, seriesId: string, email: string) {
    await this.loadActive(hostId, seriesId);

    const removed = await this.repository.removeInvitee(
      seriesId,
      hostId,
      email,
    );
    const upcoming = await this.repository.findFutureOccurrences(
      seriesId,
      new Date(),
    );

    await this.repository.revokeInvitee(
      upcoming.map((meeting) => meeting._id),
      email,
    );

    return { revoked: removed };
  }

  private async loadActive(
    hostId: string,
    seriesId: string,
  ): Promise<MeetingSeries> {
    const series = await this.repository.findForHost(seriesId, hostId);

    if (!series) {
      throw new NotFoundException(SeriesMessages.NOT_FOUND);
    }

    if (series.status !== SERIES_STATUS.ACTIVE) {
      throw new ConflictException(SeriesMessages.NOT_ACTIVE);
    }

    return series;
  }
}
