import { Injectable, Logger } from '@nestjs/common';
import { PARTICIPANT_STATUS } from '../../../common/constants/participants.constant';
import { DomainEventsService } from '../../../infrastructure/events/domain-events.service';
import { LivekitService } from '../../../infrastructure/livekit/livekit.service';
import { ParticipantsRepository } from '../participants.repository';

@Injectable()
export class ParticipantsAccountService {
  private readonly logger = new Logger(ParticipantsAccountService.name);

  constructor(
    private readonly participantsRepository: ParticipantsRepository,
    private readonly events: DomainEventsService,
    private readonly livekit: LivekitService,
  ) {}

  async releaseUser(userId: string): Promise<number> {
    const open = await this.participantsRepository.findOpenForUser(userId);

    if (open.length === 0) {
      return 0;
    }

    const at = new Date();

    for (const entry of open) {
      if (entry.connectedSince) {
        await this.participantsRepository.markDisconnected(
          entry.meetingId,
          userId,
          at,
          true,
        );
      }
    }

    await this.participantsRepository.markLeftForUser(userId, at);

    for (const entry of open) {
      this.events.emit({
        type: 'participant.access.revoked',
        meetingId: entry.meetingId,
        userId,
      });

      if (entry.status === PARTICIPANT_STATUS.WAITING) {
        this.events.emit({
          type: 'participant.waiting.resolved',
          meetingId: entry.meetingId,
          userId,
          participantId: entry._id,
          outcome: 'LEFT',
        });
      }

      if (entry.connectedSince) {
        try {
          await this.livekit.removeParticipant(entry.meetingId, userId);
        } catch (err) {
          this.logger.warn(
            `Could not disconnect deleted user from ${entry.meetingId}: ${String(err)}`,
          );
        }
      }
    }

    return open.length;
  }
}
