import { Injectable } from '@nestjs/common';
import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import type { SeriesStatus } from '../../../common/constants/series.constant';
import type { PaginationParams } from '../../../common/interfaces/pagination.interface';
import { CreateInvitationsDto } from '../../invitations/dtos/create-invitations.dto';
import { CreateSeriesDto } from './dtos/create-series.dto';
import { UpdateSeriesDto } from './dtos/update-series.dto';
import { SeriesInvitationsService } from './services/series-invitations.service';
import { SeriesManagementService } from './services/series-management.service';
import { SeriesQueryService } from './services/series-query.service';

@Injectable()
export class SeriesService {
  constructor(
    private readonly management: SeriesManagementService,
    private readonly invitations: SeriesInvitationsService,
    private readonly queries: SeriesQueryService,
  ) {}

  create(hostId: string, dto: CreateSeriesDto) {
    return this.management.create(hostId, dto);
  }

  update(hostId: string, id: string, dto: UpdateSeriesDto) {
    return this.management.update(hostId, id, dto);
  }

  cancel(hostId: string, id: string) {
    return this.management.cancel(hostId, id);
  }

  list(hostId: string, pagination: PaginationParams, status?: SeriesStatus) {
    return this.queries.list(hostId, pagination, status);
  }

  get(hostId: string, id: string) {
    return this.queries.get(hostId, id);
  }

  occurrences(
    hostId: string,
    id: string,
    pagination: PaginationParams,
    status?: MeetingStatus,
  ) {
    return this.queries.occurrences(hostId, id, pagination, status);
  }

  invite(hostId: string, id: string, dto: CreateInvitationsDto) {
    return this.invitations.invite(hostId, id, dto);
  }

  revokeInvitee(hostId: string, id: string, email: string) {
    return this.invitations.revoke(hostId, id, email);
  }
}
