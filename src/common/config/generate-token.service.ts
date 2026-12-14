import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class GenerateTokenService {
  constructor(private readonly jwtService: JwtService) {}

  async jwt(email: string, id: string): Promise<string> {
    return this.jwtService.signAsync({ id, email });
  }
}
