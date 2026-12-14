import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import {
  AccountCleanupMessages,
  AdminMessages,
} from '../../common/constants/messages.constant';
import type { PaginationParams } from '../../common/interfaces/pagination.interface';
import {
  buildPaginatedResult,
  getSkipTake,
} from '../../common/utils/pagination.util';
import { ChatService } from '../chat/chat.service';
import { InvitationsService } from '../invitations/invitations.service';
import { MeetingsService } from '../meetings/meetings.service';
import { ParticipantsService } from '../participants/participants.service';
import { RecordingsService } from '../recordings/recordings.service';
import { SchedulingService } from '../scheduling/scheduling.service';
import {
  ABORT_AFTER_MS,
  CleanupStep,
  MAX_ATTEMPTS,
  MAX_ROUNDS,
  PAGE_SIZE,
  STALE_AFTER_MS,
  SWEEP_BATCH,
  TOMBSTONE_RETENTION_MS,
} from './account-cleanup.constants';
import { AccountCleanupProducer } from './account-cleanup.producer';
import { AccountCleanupRepository } from './account-cleanup.repository';

@Injectable()
export class AccountCleanupService {
  private readonly logger = new Logger(AccountCleanupService.name);

  constructor(
    private readonly repository: AccountCleanupRepository,
    private readonly meetingsService: MeetingsService,
    private readonly schedulingService: SchedulingService,
    private readonly invitationsService: InvitationsService,
    private readonly participantsService: ParticipantsService,
    private readonly chatService: ChatService,
    private readonly recordingsService: RecordingsService,
    private readonly producer: AccountCleanupProducer,
  ) {}

  async beforeDelete(userId: string, email: string): Promise<void> {
    const live = await this.meetingsService.listMine(
      userId,
      { page: 1, limit: 1 },
      { status: MEETING_STATUS.LIVE },
    );

    if (live.meta.total > 0) {
      throw new ConflictException(AccountCleanupMessages.HAS_LIVE_MEETING);
    }

    await this.repository.createIfAbsent(userId);

    await this.schedulingService.cancelHostedSeries(userId);
    await this.cancelScheduledMeetings(userId);

    await this.schedulingService.flushNotifications();

    await this.invitationsService.removeForUser(userId, email);
    await this.schedulingService.removeSeriesInvitee(email);
  }

  async afterDelete(userId: string): Promise<void> {
    await this.schedule(userId);
  }

  async purge(userId: string): Promise<void> {
    const deletion = await this.repository.find(userId);

    if (!deletion || deletion.completedAt) {
      return;
    }

    if (!(await this.repository.isDeleted(userId))) {
      if (Date.now() - deletion.requestedAt.getTime() > ABORT_AFTER_MS) {
        await this.repository.remove(userId);
        this.logger.warn(
          `Dropped cleanup record of ${userId}: account was never deleted`,
        );
      }
      return;
    }

    const done = new Set(deletion.completedSteps ?? []);

    try {
      for (const step of this.steps()) {
        if (done.has(step.name)) {
          continue;
        }

        await step.run(userId);
        await this.repository.markStep(userId, step.name);
      }

      await this.repository.complete(
        userId,
        new Date(Date.now() + TOMBSTONE_RETENTION_MS),
      );

      this.logger.log(`Account cleanup completed for ${userId}`);
    } catch (error) {
      const attempts = await this.repository.recordFailure(
        userId,
        error instanceof Error ? error.message : String(error),
      );

      if (attempts >= MAX_ATTEMPTS) {
        this.logger.error(
          `Account cleanup of ${userId} failed ${attempts} times and needs manual attention`,
        );
      }

      throw error;
    }
  }

  async sweep(): Promise<number> {
    const pending = await this.repository.findIncomplete(
      new Date(Date.now() - STALE_AFTER_MS),
      SWEEP_BATCH,
    );

    for (const deletion of pending) {
      await this.schedule(deletion._id);
    }

    return pending.length;
  }

  async listPending(stuckOnly: boolean, pagination: PaginationParams) {
    const { skip, take } = getSkipTake(pagination);

    const [items, total] = await Promise.all([
      this.repository.findPending(stuckOnly, skip, take),
      this.repository.countPending(stuckOnly),
    ]);

    return buildPaginatedResult(
      items.map((deletion) => ({
        userId: deletion._id,
        requestedAt: deletion.requestedAt,
        completedSteps: deletion.completedSteps ?? [],
        attempts: deletion.attempts,
        lastError: deletion.lastError,
        stuck: deletion.attempts >= MAX_ATTEMPTS,
      })),
      total,
      pagination,
    );
  }

  async retry(userId: string): Promise<void> {
    const deletion = await this.repository.find(userId);

    if (!deletion || deletion.completedAt) {
      throw new NotFoundException(AdminMessages.NO_PENDING_CLEANUP);
    }

    await this.repository.resetForRetry(userId);

    try {
      await this.producer.schedulePurge(userId);
    } catch (err) {
      this.logger.error(`Failed to queue cleanup retry for ${userId}`, err);
      throw new ServiceUnavailableException(AdminMessages.QUEUE_UNAVAILABLE);
    }
  }

  private steps(): {
    name: CleanupStep;
    run: (userId: string) => Promise<void>;
  }[] {
    return [
      {
        name: CleanupStep.LIVE_MEETINGS,
        run: (userId) => this.endHostedLiveMeetings(userId),
      },
      {
        name: CleanupStep.PARTICIPANTS,
        run: async (userId) => {
          await this.participantsService.releaseUser(userId);
        },
      },
      {
        name: CleanupStep.CHAT,
        run: async (userId) => {
          await this.chatService.scrubUserMessages(userId);
        },
      },
      {
        name: CleanupStep.RECORDINGS,
        run: async (userId) => {
          const { remaining } =
            await this.recordingsService.purgeForHost(userId);

          if (remaining > 0) {
            throw new Error(`${remaining} recordings are not deletable yet`);
          }
        },
      },
      {
        name: CleanupStep.DESCRIPTIONS,
        run: async (userId) => {
          await this.meetingsService.clearHostedDescriptions(userId);
          await this.schedulingService.clearHostedSeriesDescriptions(userId);
        },
      },
    ];
  }

  private async endHostedLiveMeetings(userId: string): Promise<void> {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const page = await this.meetingsService.listMine(
        userId,
        { page: 1, limit: PAGE_SIZE },
        { status: MEETING_STATUS.LIVE },
      );

      if (page.items.length === 0) {
        return;
      }

      for (const meeting of page.items) {
        await this.meetingsService.end(userId, meeting.id);
      }
    }
  }

  private async cancelScheduledMeetings(userId: string): Promise<void> {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const page = await this.meetingsService.listMine(
        userId,
        { page: 1, limit: PAGE_SIZE },
        { status: MEETING_STATUS.SCHEDULED },
      );

      if (page.items.length === 0) {
        return;
      }

      let progressed = false;

      for (const meeting of page.items) {
        try {
          await this.meetingsService.cancel(userId, meeting.id);
          progressed = true;
        } catch (error) {
          if (!(error instanceof HttpException)) {
            throw error;
          }
        }
      }

      if (!progressed) {
        return;
      }
    }
  }

  private async schedule(userId: string): Promise<void> {
    try {
      await this.producer.schedulePurge(userId);
    } catch (err) {
      this.logger.error(`Failed to queue cleanup for ${userId}`, err);
    }
  }
}
