import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { MEETING_STATUS } from '../../common/constants/meetings.constant';
import { PARTICIPANT_ROLE } from '../../common/constants/participants.constant';
import { DomainEventsService } from '../../infrastructure/events/domain-events.service';
import { RealtimeRedisService } from '../../infrastructure/realtime/realtime-redis.service';
import { MeetingsService } from '../meetings/meetings.service';
import type { RealtimeContext } from '../realtime/realtime.types';
import type { ReactionType } from './helpers/reactions.constants';
import {
  HANDS_FIELD,
  MAX_RAISED_HANDS,
  REACTION_TYPES,
} from './helpers/reactions.constants';
import { ReactionsRepository } from './reactions.repository';

@Injectable()
export class ReactionsService implements OnModuleInit {
  constructor(
    private readonly redis: RealtimeRedisService,
    private readonly reactionsRepository: ReactionsRepository,
    private readonly meetingsService: MeetingsService,
    private readonly events: DomainEventsService,
  ) {}

  onModuleInit() {
    this.events.listen('meeting.closed', ({ meetingId }) =>
      this.flush(meetingId),
    );
  }

  async react(ctx: RealtimeContext, reaction: ReactionType): Promise<void> {
    await this.redis.incrementCount(ctx.meetingId, reaction);
  }

  async raiseHand(ctx: RealtimeContext) {
    const result = await this.redis.raiseHand(
      ctx.meetingId,
      ctx.userId,
      MAX_RAISED_HANDS,
    );

    if (!result) {
      throw new ConflictException('Too many raised hands');
    }

    if (result.added) {
      await this.redis.incrementCount(ctx.meetingId, HANDS_FIELD);
    }

    return result;
  }

  lowerHand(meetingId: string, userId: string): Promise<boolean> {
    return this.redis.lowerHand(meetingId, userId);
  }

  async lowerOther(
    ctx: RealtimeContext,
    targetUserId: string,
  ): Promise<boolean> {
    if (
      ctx.role !== PARTICIPANT_ROLE.HOST &&
      ctx.role !== PARTICIPANT_ROLE.CO_HOST
    ) {
      throw new ForbiddenException('Only the host or a co-host can do this');
    }

    return this.redis.lowerHand(ctx.meetingId, targetUserId.toLowerCase());
  }

  listHands(meetingId: string): Promise<string[]> {
    return this.redis.listHands(meetingId);
  }

  async flush(meetingId: string): Promise<void> {
    const { [HANDS_FIELD]: hands = 0, ...reactions } =
      await this.redis.takeCounts(meetingId);

    await this.redis.clearHands(meetingId);

    const total = Object.values(reactions).reduce((sum, n) => sum + n, 0);

    if (total === 0 && hands === 0) {
      return;
    }

    await this.reactionsRepository.save(meetingId, reactions, total, hands);
  }

  async summary(hostId: string, meetingId: string) {
    const meeting = await this.meetingsService.findRecordById(meetingId);

    if (!meeting || meeting.hostId !== hostId) {
      throw new NotFoundException('Meeting not found');
    }

    if (meeting.status !== MEETING_STATUS.ENDED) {
      throw new ConflictException(
        'The summary is available after the meeting ends',
      );
    }

    const stored = await this.reactionsRepository.find(meetingId);

    return {
      meetingId,
      reactions: Object.fromEntries(
        REACTION_TYPES.map((type) => [type, stored?.reactions?.[type] ?? 0]),
      ),
      totalReactions: stored?.totalReactions ?? 0,
      handRaises: stored?.handRaises ?? 0,
    };
  }
}
