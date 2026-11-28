import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'path';
import { AppModule } from './app.module';
import { config } from './common/config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  app.setGlobalPrefix('api');
  app.enableCors({ origin: config.webOrigin === '*' ? true : config.webOrigin.split(','), credentials: true });
  app.useBodyParser('json', { limit: '5mb' });
  app.useStaticAssets(resolve(config.uploadDir), { prefix: '/uploads/' });
  app.enableShutdownHooks();
  await app.listen(config.port, '0.0.0.0');
  console.log(`Kilelo API running on http://localhost:${config.port}/api`);
}
bootstrap();
