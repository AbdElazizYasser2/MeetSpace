import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Subscription } from 'rxjs';
import { filter, Subject } from 'rxjs';

import type { ParticipantRole } from '../../common/constants/participants.constant';
import { RecordingStatus } from '../../common/constants/recordings.constant';

export type WaitingOutcome = 'ADMITTED' | 'DENIED' | 'REMOVED' | 'LEFT';

export type DomainEvent =
  | { type: 'participant.access.revoked'; meetingId: string; userId: string }
  | {
      type: 'participant.waiting.started';
      meetingId: string;
      userId: string;
      participantId: string;
    }
  | {
      type: 'participant.waiting.resolved';
      meetingId: string;
      userId: string;
      participantId: string;
      outcome: WaitingOutcome;
    }
  | {
      type: 'participant.role.changed';
      meetingId: string;
      userId: string;
      role: ParticipantRole;
    }
  | { type: 'meeting.closed'; meetingId: string }
  | {
      type: 'meeting.settings.changed';
      meetingId: string;
      actorId: string;
      chatEnabled: boolean;
      waitingRoomEnabled: boolean;
      recordingAllowed: boolean;
    }
  | {
      type: 'recording.state.changed';
      meetingId: string;
      recording: boolean;
      status: RecordingStatus;
    }
  | {
      type: 'chat.message.deleted';
      meetingId: string;
      messageId: string;
      senderId: string;
      recipientId: string | null;
    };

type EventOf<T extends DomainEvent['type']> = Extract<DomainEvent, { type: T }>;

@Injectable()
export class DomainEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsService.name);
  private readonly subject = new Subject<DomainEvent>();
  private readonly subscriptions: Subscription[] = [];

  emit(event: DomainEvent): void {
    this.subject.next(event);
  }

  listen<T extends DomainEvent['type']>(
    type: T,
    handler: (event: EventOf<T>) => void | Promise<void>,
  ): void {
    const subscription = this.subject
      .pipe(filter((event): event is EventOf<T> => event.type === type))
      .subscribe((event) => {
        Promise.resolve()
          .then(() => handler(event))
          .catch((err: unknown) => {
            this.logger.error(
              `Handler for "${type}" failed`,
              err instanceof Error ? err.stack : String(err),
            );
          });
      });

    this.subscriptions.push(subscription);
  }

  onModuleDestroy(): void {
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());

    this.subscriptions.length = 0;
    this.subject.complete();
  }
}
