import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { raw } from 'express';
import helmet from 'helmet';

import { AppModule } from './app.module';
import {
  buildCorsOptions,
  parseTrustProxyHops,
  resolveAllowedOrigins,
} from './common/config/cors.config';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { requestId } from './common/middlewares/request-id.middleware';
import { createValidationPipe } from './common/pipes/validation.pipe';
import { RedisIoAdapter } from './infrastructure/realtime/redis-io.adapter';

process.on('unhandledRejection', (reason) => {
  Logger.error(
    `Unhandled rejection: ${reason instanceof Error ? reason.stack : String(reason)}`,
    undefined,
    'Process',
  );
});

process.on('uncaughtException', (error) => {
  Logger.error(`Uncaught exception: ${error.stack}`, undefined, 'Process');
  process.exit(1);
});

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');
  const isProd = config.get<string>('NODE_ENV') === 'production';

  app.use(requestId);

  app.use('/webhooks/livekit', raw({ type: () => true, limit: '256kb' }));

  app.setGlobalPrefix('api', {
    exclude: ['health', 'health/ready', 'health/details', 'webhooks/livekit'],
  });

  app.enableShutdownHooks();

  const hops = parseTrustProxyHops(config.get<string>('TRUST_PROXY_HOPS'));

  app.set('trust proxy', hops);

  if (isProd && hops === 0) {
    logger.warn(
      'TRUST_PROXY_HOPS=0 in production. Behind a proxy every client will share the proxy IP and the rate limiter will count them together.',
    );
  }

  app.use(
    helmet({
      contentSecurityPolicy: isProd ? undefined : false,
      crossOriginEmbedderPolicy: false,
      hsts: false,
    }),
  );

  const origins = resolveAllowedOrigins(
    config.get<string>('CORS_ORIGINS'),
    config.get<string>('FRONTEND_URL'),
    isProd,
  );

  app.enableCors(buildCorsOptions(origins));
  logger.log(`CORS allowed origins: ${origins.join(', ')}`);

  app.useGlobalPipes(createValidationPipe());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TimeoutInterceptor());

  const ioAdapter = new RedisIoAdapter(app, config);

  await ioAdapter.connectToRedis();
  app.useWebSocketAdapter(ioAdapter);

  const port = Number(config.get<string>('PORT', '3000'));

  await app.listen(port);

  logger.log(`Application is running on: ${await app.getUrl()}`);
}
