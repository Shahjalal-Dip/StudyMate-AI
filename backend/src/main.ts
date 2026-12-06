import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const cfg = app.get(ConfigService);
  configureApp(app);
  app.set('trust proxy', 1); // correct client IPs for rate limiting behind Render/Railway/etc.

  const origins = (cfg.get<string>('CORS_ORIGIN') ?? 'http://localhost:5173').split(',').map((s) => s.trim());
  app.enableCors({ origin: origins, credentials: false });

  const swagger = new DocumentBuilder()
    .setTitle('StudyMate AI API')
    .setDescription('Upload PDFs, ask grounded questions, summarize, and take quizzes.')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swagger));

  const port = Number(cfg.get('PORT') ?? 3000);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API ready on http://localhost:${port}/api  (docs: /api/docs)`);
}
bootstrap();
