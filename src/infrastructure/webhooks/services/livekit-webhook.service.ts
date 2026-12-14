import {
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { EgressStatus } from 'livekit-server-sdk';

import type { WebhookEvent } from 'livekit-server-sdk';

import { MEETING_STATUS } from '../../../common/constants/meetings.constant';
import { PARTICIPANT_STATUS } from '../../../common/constants/participants.constant';

import { LivekitService } from '../../../infrastructure/livekit/livekit.service';

import { UUID_PATTERN } from '../../../modules/meetings/helpers/meetings.constants';
import { MeetingsService } from '../../../modules/meetings/meetings.service';
import { ParticipantsService } from '../../../modules/participants/participants.service';
import { RecordingsService } from '../../../modules/recordings/recordings.service';

import { eventTime } from '../helpers/webhooks.utils';

@Injectable()
export class LivekitWebhookService {
  private readonly logger = new Logger(LivekitWebhookService.name);

  constructor(
    private readonly livekit: LivekitService,
    private readonly meetingsService: MeetingsService,
    private readonly participantsService: ParticipantsService,
    private readonly recordings: RecordingsService,
  ) {}

  async handle(
    rawBody: string,
    authorization: string | undefined,
  ): Promise<void> {
    const event = await this.verify(rawBody, authorization);

    const roomName = event.room?.name ?? event.egressInfo?.roomName;

    const at = eventTime(event);

    if (
      event.event === 'egress_started' ||
      event.event === 'egress_updated' ||
      event.event === 'egress_ended'
    ) {
      return this.onEgress(event.egressInfo, at);
    }

    if (!roomName || !UUID_PATTERN.test(roomName)) {
      return;
    }

    switch (event.event) {
      case 'participant_joined':
        return this.onParticipantJoined(
          roomName,
          event.participant?.identity,
          at,
        );

      case 'participant_left':
      case 'participant_connection_aborted':
        return this.onParticipantLeft(
          roomName,
          event.participant?.identity,
          at,
        );

      case 'room_finished':
        return this.onRoomFinished(roomName, at);

      default:
        return;
    }
  }

  private async onParticipantJoined(
    roomName: string,
    identity: string | undefined,
    at: Date,
  ): Promise<void> {
    if (!identity || !UUID_PATTERN.test(identity)) {
      return;
    }

    const meeting = await this.meetingsService.findRecordById(roomName);

    if (!meeting) {
      return;
    }

    if (
      meeting.status === MEETING_STATUS.ENDED ||
      meeting.status === MEETING_STATUS.CANCELLED
    ) {
      await this.enforce(
        `close room of ${meeting.status} meeting ${roomName}`,
        () => this.livekit.deleteRoom(roomName),
      );
      return;
    }

    if (meeting.status !== MEETING_STATUS.LIVE) {
      await this.kick(roomName, identity, 'meeting is not live');
      return;
    }

    const entry = await this.participantsService.findEntry(roomName, identity);

    if (entry?.status !== PARTICIPANT_STATUS.ADMITTED) {
      await this.kick(roomName, identity, `status ${entry?.status ?? 'none'}`);
      return;
    }

    await this.participantsService.recordConnected(roomName, identity, at);
  }

  private async onParticipantLeft(
    roomName: string,
    identity: string | undefined,
    at: Date,
  ): Promise<void> {
    if (!identity || !UUID_PATTERN.test(identity)) {
      return;
    }

    await this.participantsService.recordDisconnected(roomName, identity, at);
  }

  private async onRoomFinished(roomName: string, at: Date): Promise<void> {
    const meeting = await this.meetingsService.findRecordById(roomName);

    if (
      !meeting ||
      (meeting.status !== MEETING_STATUS.LIVE &&
        meeting.status !== MEETING_STATUS.ENDED)
    ) {
      return;
    }

    if (meeting.status === MEETING_STATUS.LIVE) {
      await this.meetingsService.endFromWebhook(roomName, at);
    }

    const closeAt =
      meeting.endedAt && meeting.endedAt < at ? meeting.endedAt : at;

    await this.participantsService.closeMeeting(roomName, closeAt);
  }

  private async onEgress(
    info: WebhookEvent['egressInfo'],
    at: Date,
  ): Promise<void> {
    if (!info?.egressId) {
      return;
    }

    const file = info.fileResults?.[0];

    await this.recordings.handleEgress(
      {
        egressId: info.egressId,
        status: EgressStatus[info.status] ?? 'UNKNOWN',
        error: info.error || null,
        sizeBytes: file?.size !== undefined ? Number(file.size) : null,
        durationSeconds:
          file?.duration !== undefined
            ? Math.round(Number(file.duration) / 1e9)
            : null,
      },
      at,
    );
  }

  private async verify(
    rawBody: string,
    authorization: string | undefined,
  ): Promise<WebhookEvent> {
    try {
      return await this.livekit.receiveWebhook(rawBody, authorization);
    } catch (err) {
      if (err instanceof HttpException) {
        throw err;
      }

      throw new UnauthorizedException('Invalid webhook signature');
    }
  }

  private kick(roomName: string, identity: string, reason: string) {
    this.logger.warn(`Disconnecting ${identity} from ${roomName}: ${reason}`);

    return this.enforce(`disconnect ${identity}`, () =>
      this.livekit.removeParticipant(roomName, identity),
    );
  }

  private async enforce(what: string, action: () => Promise<void>) {
    try {
      await action();
    } catch (err) {
      this.logger.error(`Failed to ${what}`, err);
      throw new ServiceUnavailableException('Enforcement failed');
    }
  }
}
