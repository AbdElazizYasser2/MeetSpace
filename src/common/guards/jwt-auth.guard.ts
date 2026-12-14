import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthTokenService } from '../../modules/auth/services/auth-token.service';
import { AuthMessages } from '../constants/messages.constant';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';

interface JwtPayload {
  id: string;
  email: string;
  iat?: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authTokenService: AuthTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
      throw new UnauthorizedException(AuthMessages.Jwt.TOKEN_REQUIRED);
    }

    if (await this.authTokenService.isRevoked(token)) {
      throw new UnauthorizedException(AuthMessages.Jwt.TOKEN_REVOKED);
    }

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException(
        AuthMessages.Jwt.INVALID_OR_EXPIRED_TOKEN,
      );
    }

    if (
      await this.authTokenService.isIssuedBeforeCutoff(payload.id, payload.iat)
    ) {
      throw new UnauthorizedException(AuthMessages.Jwt.TOKEN_REVOKED);
    }

    req.user = { id: payload.id, email: payload.email };
    req.token = token;

    return true;
  }
}
