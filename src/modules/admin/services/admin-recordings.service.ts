import { Injectable } from '@nestjs/common';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../../common/utils/pagination.util';
import { RecordingsService } from '../../recordings/recordings.service';
import { AdminRepository } from '../admin.repository';
import { AdminRecordingsQueryDto } from '../dtos/admin-query.dto';
import { toAdminRecordingItem } from '../helpers/admin.utils';

@Injectable()
export class AdminRecordingsService {
  constructor(
    private readonly repository: AdminRepository,
    private readonly recordingsService: RecordingsService,
  ) {}

  async list(query: AdminRecordingsQueryDto) {
    const { page, limit, ...rest } = query;
    const filter = {
      ...rest,
      hostId: rest.hostId?.toLowerCase(),
      meetingId: rest.meetingId?.toLowerCase(),
    };
    const pagination = { page, limit };
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findRecordings(filter, skip, take),
      this.repository.countRecordings(filter),
    ]);

    const names = await this.repository.userNames([
      ...new Set(items.map((recording) => recording.hostId)),
    ]);

    return buildPaginatedResult(
      items.map((recording) =>
        toAdminRecordingItem(
          recording,
          names.get(recording.hostId) ?? 'Unknown',
        ),
      ),
      total,
      pagination,
    );
  }

  remove(adminId: string, id: string) {
    return this.recordingsService.removeByAdmin(adminId, id);
  }
}
