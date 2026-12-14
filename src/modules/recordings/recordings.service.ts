import { Injectable } from '@nestjs/common';
import type { RecordingStatus } from '../../common/constants/recordings.constant';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import type { EgressEventInfo } from './helpers/recordings.types';
import { RecordingsAccessService } from './services/recordings-access.service';
import { RecordingsControlService } from './services/recordings-control.service';
import { RecordingsEgressService } from './services/recordings-egress.service';
import { RecordingsMaintenanceService } from './services/recordings-maintenance.service';

@Injectable()
export class RecordingsService {
  constructor(
    private readonly control: RecordingsControlService,
    private readonly access: RecordingsAccessService,
    private readonly egress: RecordingsEgressService,
    private readonly maintenance: RecordingsMaintenanceService,
  ) {}

  start(userId: string, meetingId: string) {
    return this.control.start(userId, meetingId);
  }

  stop(userId: string, meetingId: string) {
    return this.control.stop(userId, meetingId);
  }

  current(userId: string, meetingId: string) {
    return this.control.current(userId, meetingId);
  }

  isActive(meetingId: string) {
    return this.control.isActive(meetingId);
  }

  listMine(
    hostId: string,
    pagination: PaginationParams,
    status?: RecordingStatus,
  ) {
    return this.access.listMine(hostId, pagination, status);
  }

  listForMeeting(
    userId: string,
    meetingId: string,
    pagination: PaginationParams,
  ) {
    return this.access.listForMeeting(userId, meetingId, pagination);
  }

  get(userId: string, id: string) {
    return this.access.get(userId, id);
  }

  download(userId: string, id: string, inline: boolean) {
    return this.access.download(userId, id, inline);
  }

  setShared(hostId: string, id: string, shared: boolean) {
    return this.access.setShared(hostId, id, shared);
  }

  remove(hostId: string, id: string) {
    return this.access.remove(hostId, id);
  }

  handleEgress(info: EgressEventInfo, at: Date) {
    return this.egress.handle(info, at);
  }

  purgeForHost(hostId: string) {
    return this.maintenance.purgeForHost(hostId);
  }

  removeByAdmin(adminId: string, id: string) {
    return this.access.removeByAdmin(adminId, id);
  }
}
