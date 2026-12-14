import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';

import { GenerateTokenService } from '../../common/config/generate-token.service';

import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';

import { SendEmailModule } from '../../infrastructure/queues/send-email.module';
import { RedisModule } from '../../infrastructure/redis/redis.module';

import { User, UserSchema } from '../users/schemas/users.schema';

import { AuthController } from './auth.controller';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';

import { AuthTokenService } from './services/auth-token.service';
import { PasswordService } from './services/password.service';

const UserModel = MongooseModule.forFeature(
  [{ name: User.name, schema: UserSchema }],
  DATABASE_CONNECTION_NAME,
);

@Module({
  imports: [
    UserModel,
    RedisModule,
    SendEmailModule,

    JwtModule.registerAsync({
      inject: [ConfigService],

      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET');

        if (!secret || secret.length < 32) {
          throw new Error('JWT_SECRET must be set and at least 32 characters');
        }

        return {
          secret,

          signOptions: {
            algorithm: 'HS256' as const,
            expiresIn: Number(config.get('JWT_EXPIRES_IN_SECONDS', 3600)),
          },

          verifyOptions: {
            algorithms: ['HS256' as const],
          },
        };
      },
    }),
  ],

  controllers: [AuthController],

  providers: [
    AuthService,
    AuthRepository,
    AuthTokenService,
    GenerateTokenService,
    PasswordService,
  ],

  exports: [UserModel, JwtModule, AuthTokenService, PasswordService],
})
export class AuthModule {}
