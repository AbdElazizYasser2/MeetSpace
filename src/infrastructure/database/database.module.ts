import { Logger, Module } from '@nestjs/common';

import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, MongooseModuleOptions } from '@nestjs/mongoose';

import {
  DATABASE_CONNECTION_NAME,
  DATABASE_MESSAGES,
} from './database.constants';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      connectionName: DATABASE_CONNECTION_NAME,

      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (configService: ConfigService): MongooseModuleOptions => ({
        uri: configService.getOrThrow<string>('MONGODB_URI'),

        connectionFactory: (connection) => {
          const logger = new Logger('Database');

          connection.on('connected', () => {
            logger.log(DATABASE_MESSAGES.CONNECTION_ESTABLISHED);
          });

          connection.on('error', (error: Error) => {
            logger.error(DATABASE_MESSAGES.CONNECTION_ERROR, error.stack);
          });

          connection.on('disconnected', () => {
            logger.warn(DATABASE_MESSAGES.CONNECTION_DISCONNECTED);
          });

          return connection;
        },

        retryAttempts: 5,
        retryDelay: 3000,

        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,

        autoIndex: configService.get<string>('NODE_ENV') !== 'production',
      }),
    }),
  ],
})
export class DatabaseModule {}
