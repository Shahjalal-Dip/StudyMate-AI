import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { ensureVectorExtension, sslOption } from './common/db-init';
import { ChatModule } from './chat/chat.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DocumentsModule } from './documents/documents.module';
import { ALL_ENTITIES } from './entities';
import { HealthController } from './health.controller';
import { QuizModule } from './quiz/quiz.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env) => {
        if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required (see .env.example).');
        if (!env.JWT_SECRET || env.JWT_SECRET.length < 16) throw new Error('JWT_SECRET is required and must be at least 16 characters.');
        return env;
      },
    }),
    // Global limit; AI-heavy endpoints use stricter @Throttle values. Disabled while testing.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 120 }], skipIf: () => process.env.NODE_ENV === 'test' }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (cfg: ConfigService) => {
        const url = cfg.getOrThrow<string>('DATABASE_URL');
        const ssl = cfg.get('DATABASE_SSL') === 'true';
        await ensureVectorExtension(url, ssl);
        return {
          type: 'postgres' as const,
          url,
          ssl: sslOption(ssl),
          entities: ALL_ENTITIES,
          synchronize: cfg.get('DB_SYNC') !== 'false',
          // Serverless databases (Neon) suspend when idle and drop connections: recycle idle ones
          // quickly and allow time for a cold start when the first query arrives.
          extra: { max: 8, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 30_000 },
        };
      },
    }),
    AiModule,
    AuthModule,
    DocumentsModule,
    ChatModule,
    QuizModule,
    DashboardModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
