import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthTokenService } from '../auth/services/auth-token.service';
import { MAX_TOKEN_LENGTH } from './realtime.constants';

interface JwtPayload {
  id: string;
  iat?: number;
}

@Injectable()
export class RealtimeAuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authTokenService: AuthTokenService,
  ) {}

  async authenticate(token: unknown): Promise<{
    userId: string;
    token: string;
    issuedAt: number | null;
  }> {
    if (
      typeof token !== 'string' ||
      !token ||
      token.length > MAX_TOKEN_LENGTH
    ) {
      throw new Error('Missing or invalid token');
    }

    if (await this.authTokenService.isRevoked(token)) {
      throw new Error('Token revoked');
    }

    const payload = await this.jwtService.verifyAsync<JwtPayload>(token);

    if (
      await this.authTokenService.isIssuedBeforeCutoff(payload.id, payload.iat)
    ) {
      throw new Error('Session revoked');
    }

    return { userId: payload.id, token, issuedAt: payload.iat ?? null };
  }

  async stillValid(
    userId: string,
    token: string,
    issuedAt: number | null,
  ): Promise<boolean> {
    if (await this.authTokenService.isRevoked(token)) {
      return false;
    }

    return !(await this.authTokenService.isIssuedBeforeCutoff(
      userId,
      issuedAt ?? undefined,
    ));
  }
}
