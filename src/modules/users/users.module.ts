import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { DATABASE_CONNECTION_NAME } from '../../infrastructure/database/database.constants';

import { SendEmailModule } from '../../infrastructure/queues/send-email.module';
import { AuthModule } from '../auth/auth.module';

import { User, UserSchema } from './schemas/users.schema';

import { UsersAccountService } from './services/users-account.service';
import { UsersAdminService } from './services/users-admin.service';
import { UsersProfileService } from './services/users-profile.service';
import { UsersSecurityService } from './services/users-security.service';

import { UsersAdminController } from './users-admin.controller';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { AccountCleanupModule } from '../account-cleanup/account-cleanup.module';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      DATABASE_CONNECTION_NAME,
    ),
    AuthModule,
    SendEmailModule,
    AccountCleanupModule,
  ],
  controllers: [UsersController, UsersAdminController],
  providers: [
    UsersService,
    UsersRepository,
    UsersProfileService,
    UsersSecurityService,
    UsersAccountService,
    UsersAdminService,
  ],
  exports: [UsersService],
})
export class UsersModule {}
