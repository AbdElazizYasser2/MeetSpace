import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';

import { GenerateTokenService } from '../../../common/config/generate-token.service';
import { RedisService } from '../../../infrastructure/redis/redis.service';

interface TokenPayload {
  id: string;
  email: string;
  exp?: number;
}

interface AuthTokenUser {
  id: string;
  email: string;
}

const USER_CUTOFF_TTL_SECONDS = 24 * 60 * 60;

@Injectable()
export class AuthTokenService {
  constructor(
    private readonly generateTokenService: GenerateTokenService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
  ) {}

  async generate(user: AuthTokenUser) {
    return this.generateTokenService.jwt(user.email, user.id);
  }

  private getBlacklistKey(token: string): string {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    return `blacklisted-token:${tokenHash}`;
  }

  private getCutoffKey(userId: string): string {
    return `user-tokens-valid-after:${userId}`;
  }

  async revoke(token: string, userId: string): Promise<void> {
    let payload: TokenPayload;

    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.id !== userId || !payload.exp) {
      throw new UnauthorizedException('Invalid token');
    }

    const remainingSeconds = Math.ceil(
      (payload.exp * 1000 - Date.now()) / 1000,
    );

    if (remainingSeconds <= 0) {
      throw new UnauthorizedException('Token already expired');
    }

    await this.redisService.set(
      this.getBlacklistKey(token),
      true,
      remainingSeconds,
    );
  }

  async isRevoked(token: string): Promise<boolean> {
    const revoked = await this.redisService.get<boolean>(
      this.getBlacklistKey(token),
    );

    return revoked === true;
  }

  async revokeAllForUser(userId: string): Promise<void> {
    const cutoff = Math.floor(Date.now() / 1000);

    await this.redisService.set(
      this.getCutoffKey(userId),
      cutoff,
      USER_CUTOFF_TTL_SECONDS,
    );
  }

  async isIssuedBeforeCutoff(
    userId: string,
    issuedAt?: number,
  ): Promise<boolean> {
    const cutoff = await this.redisService.get<number>(
      this.getCutoffKey(userId),
    );

    if (!cutoff) {
      return false;
    }

    return typeof issuedAt !== 'number' || issuedAt < cutoff;
  }
}
