import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { WebhookEvent } from 'livekit-server-sdk';

import {
  AccessToken,
  EgressClient,
  EgressStatus,
  EncodedFileOutput,
  EncodingOptionsPreset,
  RoomServiceClient,
  S3Upload,
  WebhookReceiver,
} from 'livekit-server-sdk';

import type { S3Settings } from '../storage/storage.types';

const DEFAULT_TOKEN_TTL_SECONDS = 600;
const MIN_TOKEN_TTL_SECONDS = 60;
const MAX_TOKEN_TTL_SECONDS = 3600;

function readProp(err: unknown, key: string): unknown {
  return typeof err === 'object' && err !== null && key in err
    ? (err as Record<string, unknown>)[key]
    : undefined;
}

function isNotFound(err: unknown): boolean {
  return (
    readProp(err, 'code') === 'not_found' || readProp(err, 'status') === 404
  );
}

function isAlreadyExists(err: unknown): boolean {
  return (
    readProp(err, 'code') === 'already_exists' ||
    readProp(err, 'status') === 409
  );
}

@Injectable()
export class LivekitService {
  private client: RoomServiceClient | null = null;
  private receiver: WebhookReceiver | null = null;
  private egressClient: EgressClient | null = null;

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.get('LIVEKIT_URL') &&
      this.config.get('LIVEKIT_API_KEY') &&
      this.config.get('LIVEKIT_API_SECRET'),
    );
  }

  private apiUrl(): string {
    const override = this.config.get<string>('LIVEKIT_API_URL');
    const { url } = this.credentials();

    return (override || url)
      .replace(/^wss:/, 'https:')
      .replace(/^ws:/, 'http:');
  }

  async isReachable(): Promise<boolean> {
    if (!this.isConfigured()) {
      return false;
    }

    try {
      const response = await fetch(this.apiUrl(), {
        signal: AbortSignal.timeout(2_000),
      });

      return response.status < 500;
    } catch {
      return false;
    }
  }

  async createRoom(
    name: string,
    maxParticipants: number,
    emptyTimeoutSeconds: number,
  ): Promise<void> {
    try {
      await this.getClient().createRoom({
        name,
        maxParticipants,
        emptyTimeout: emptyTimeoutSeconds,
      });
    } catch (err) {
      if (!isAlreadyExists(err)) {
        throw err;
      }
    }
  }

  async deleteRoom(name: string): Promise<void> {
    try {
      await this.getClient().deleteRoom(name);
    } catch (err) {
      if (!isNotFound(err)) {
        throw err;
      }
    }
  }

  async listRoomNames(): Promise<string[]> {
    const rooms = await this.getClient().listRooms();

    return rooms.map((room) => room.name);
  }

  async removeParticipant(room: string, identity: string): Promise<void> {
    try {
      await this.getClient().removeParticipant(room, identity);
    } catch (err) {
      if (!isNotFound(err)) {
        throw err;
      }
    }
  }

  async createAccessToken(input: {
    room: string;
    identity: string;
    name: string;
  }): Promise<{ token: string; ttlSeconds: number; url: string }> {
    const { apiKey, apiSecret, url } = this.credentials();
    const ttlSeconds = this.tokenTtlSeconds();

    const token = new AccessToken(apiKey, apiSecret, {
      identity: input.identity,
      name: input.name,
      ttl: ttlSeconds,
    });

    token.addGrant({
      roomJoin: true,
      room: input.room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return { token: await token.toJwt(), ttlSeconds, url };
  }

  async receiveWebhook(
    rawBody: string,
    authorization: string | undefined,
  ): Promise<WebhookEvent> {
    const { apiKey, apiSecret } = this.credentials();

    this.receiver ??= new WebhookReceiver(apiKey, apiSecret);

    return this.receiver.receive(rawBody, authorization);
  }

  async startRoomRecording(
    room: string,
    filepath: string,
    s3: S3Settings,
  ): Promise<{ egressId: string }> {
    const output = new EncodedFileOutput({
      filepath,
      output: {
        case: 's3',
        value: new S3Upload({
          accessKey: s3.accessKey,
          secret: s3.secret,
          bucket: s3.bucket,
          region: s3.region,
          endpoint: s3.endpoint,
          forcePathStyle: s3.forcePathStyle,
        }),
      },
    });

    const info = await this.getEgressClient().startRoomCompositeEgress(
      room,
      { file: output },
      {
        layout: 'speaker',
        encodingOptions: EncodingOptionsPreset.H264_720P_30,
      },
    );

    return { egressId: info.egressId };
  }

  async stopEgress(egressId: string): Promise<void> {
    await this.getEgressClient().stopEgress(egressId);
  }

  async getEgressStatus(
    egressId: string,
  ): Promise<'STARTING' | 'ACTIVE' | 'ENDING' | null> {
    const list = await this.getEgressClient().listEgress({ egressId });

    const info = list.find((item) => item.egressId === egressId);

    switch (info?.status) {
      case EgressStatus.EGRESS_STARTING:
        return 'STARTING';

      case EgressStatus.EGRESS_ACTIVE:
        return 'ACTIVE';

      case EgressStatus.EGRESS_ENDING:
        return 'ENDING';

      default:
        return null;
    }
  }

  private tokenTtlSeconds(): number {
    const value =
      Number(this.config.get('LIVEKIT_TOKEN_TTL_SECONDS')) ||
      DEFAULT_TOKEN_TTL_SECONDS;

    return Math.min(
      MAX_TOKEN_TTL_SECONDS,
      Math.max(MIN_TOKEN_TTL_SECONDS, value),
    );
  }

  private credentials() {
    const url = this.config.get<string>('LIVEKIT_URL');
    const apiKey = this.config.get<string>('LIVEKIT_API_KEY');
    const apiSecret = this.config.get<string>('LIVEKIT_API_SECRET');

    if (!url || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('LiveKit is not configured');
    }

    return { url, apiKey, apiSecret };
  }

  private getClient(): RoomServiceClient {
    if (this.client) {
      return this.client;
    }

    const { apiKey, apiSecret } = this.credentials();

    this.client = new RoomServiceClient(this.apiUrl(), apiKey, apiSecret);

    return this.client;
  }

  private getEgressClient(): EgressClient {
    if (this.egressClient) {
      return this.egressClient;
    }

    const { apiKey, apiSecret } = this.credentials();

    this.egressClient = new EgressClient(this.apiUrl(), apiKey, apiSecret);

    return this.egressClient;
  }
}
