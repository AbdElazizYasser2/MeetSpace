import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import { CreateMeetingDto } from './dtos/create-meeting.dto';
import { UpdateMeetingDto } from './dtos/update-meeting.dto';
import type { MeetingsFilter } from './helpers/meetings.types';
import { toMeetingView, toPublicView } from './helpers/meetings.utils';
import type { Meeting } from './schemas/meeting.schema';
import { MeetingsLifecycleService } from './services/meetings-lifecycle.service';
import { MeetingsManagementService } from './services/meetings-management.service';
import { MeetingsQueryService } from './services/meetings-query.service';

@Injectable()
export class MeetingsService {
  private readonly joinBaseUrl: string | null;

  constructor(
    private readonly queries: MeetingsQueryService,
    private readonly management: MeetingsManagementService,
    private readonly lifecycle: MeetingsLifecycleService,
    config: ConfigService,
  ) {
    this.joinBaseUrl =
      config.get<string>('FRONTEND_URL')?.replace(/\/+$/, '') ?? null;
  }

  private view(meeting: Meeting) {
    return toMeetingView(meeting, this.joinBaseUrl);
  }

  async create(hostId: string, dto: CreateMeetingDto) {
    return this.view(await this.management.create(hostId, dto));
  }

  async update(hostId: string, id: string, dto: UpdateMeetingDto) {
    return this.view(await this.management.update(hostId, id, dto));
  }

  async cancel(hostId: string, id: string) {
    return this.view(await this.management.cancel(hostId, id));
  }

  async start(hostId: string, id: string) {
    return this.view(await this.lifecycle.start(hostId, id));
  }

  async end(hostId: string, id: string) {
    return this.view(await this.lifecycle.end(hostId, id));
  }

  async listMine(
    hostId: string,
    pagination: PaginationParams,
    filter: MeetingsFilter,
  ) {
    const result = await this.queries.listMine(hostId, pagination, filter);

    return { ...result, items: result.items.map((m) => this.view(m)) };
  }

  async getMine(hostId: string, id: string) {
    return this.view(await this.queries.getMine(hostId, id));
  }

  async getByCode(code: string) {
    const { meeting, hostName } = await this.queries.getByCode(code);

    return toPublicView(meeting, hostName);
  }

  findRecordById(id: string) {
    return this.queries.findRecordById(id);
  }

  findRecordByCode(code: string) {
    return this.queries.findRecordByCode(code);
  }

  endFromWebhook(id: string, endedAt: Date) {
    return this.lifecycle.endFromWebhook(id, endedAt);
  }

  findRecentlyEnded(since: Date, limit: number) {
    return this.queries.findRecentlyEnded(since, limit);
  }

  findRecordsByIds(ids: string[]) {
    return this.queries.findRecordsByIds(ids);
  }

  clearHostedDescriptions(hostId: string) {
    return this.management.clearDescriptions(hostId);
  }

  endByAdmin(adminId: string, id: string) {
    return this.lifecycle.endByAdmin(adminId, id);
  }

  cancelByAdmin(adminId: string, id: string) {
    return this.management.cancelByAdmin(adminId, id);
  }
}
