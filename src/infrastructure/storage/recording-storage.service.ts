import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { S3Settings } from './storage.types';

const DEFAULT_URL_TTL_SECONDS = 600;
const MIN_URL_TTL_SECONDS = 60;
const MAX_URL_TTL_SECONDS = 3600;

function isNotFound(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };

  return (
    e?.name === 'NotFound' ||
    e?.name === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  );
}

@Injectable()
export class RecordingStorageService {
  private client: S3Client | null = null;

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.get('RECORDING_S3_BUCKET') &&
      this.config.get('RECORDING_S3_ACCESS_KEY') &&
      this.config.get('RECORDING_S3_SECRET_KEY'),
    );
  }

  egressSettings(): S3Settings {
    const location = this.location();

    return {
      accessKey:
        this.config.get<string>('RECORDING_EGRESS_ACCESS_KEY') ||
        this.config.getOrThrow<string>('RECORDING_S3_ACCESS_KEY'),
      secret:
        this.config.get<string>('RECORDING_EGRESS_SECRET_KEY') ||
        this.config.getOrThrow<string>('RECORDING_S3_SECRET_KEY'),
      ...location,
      endpoint:
        this.config.get<string>('RECORDING_EGRESS_S3_ENDPOINT') ||
        location.endpoint,
    };
  }

  async presignDownload(
    key: string,
    options: { filename: string; inline: boolean },
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const expiresInSeconds = this.urlTtlSeconds();

    const url = await getSignedUrl(
      this.getClient(),
      new GetObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        ResponseContentType: 'video/mp4',
        ResponseContentDisposition: `${options.inline ? 'inline' : 'attachment'}; filename="${options.filename}"`,
      }),
      { expiresIn: expiresInSeconds },
    );

    return { url, expiresInSeconds };
  }

  async head(key: string): Promise<{ sizeBytes: number } | null> {
    try {
      const result = await this.getClient().send(
        new HeadObjectCommand({ Bucket: this.bucket(), Key: key }),
      );

      return { sizeBytes: Number(result.ContentLength ?? 0) };
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.getClient().send(
      new DeleteObjectCommand({ Bucket: this.bucket(), Key: key }),
    );
  }

  private bucket(): string {
    return this.config.getOrThrow<string>('RECORDING_S3_BUCKET');
  }

  private location() {
    return {
      bucket: this.bucket(),
      region: this.config.get<string>('RECORDING_S3_REGION', 'us-east-1'),
      endpoint: this.config.get<string>('RECORDING_S3_ENDPOINT', ''),
      forcePathStyle:
        this.config.get<string>('RECORDING_S3_FORCE_PATH_STYLE') === 'true',
    };
  }

  private urlTtlSeconds(): number {
    const value =
      Number(this.config.get('RECORDING_URL_TTL_SECONDS')) ||
      DEFAULT_URL_TTL_SECONDS;

    return Math.min(MAX_URL_TTL_SECONDS, Math.max(MIN_URL_TTL_SECONDS, value));
  }

  private getClient(): S3Client {
    if (this.client) {
      return this.client;
    }

    const { region, endpoint, forcePathStyle } = this.location();

    this.client = new S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle,
      credentials: {
        accessKeyId: this.config.getOrThrow<string>('RECORDING_S3_ACCESS_KEY'),
        secretAccessKey: this.config.getOrThrow<string>(
          'RECORDING_S3_SECRET_KEY',
        ),
      },
    });

    return this.client;
  }
}
