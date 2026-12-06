import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiProvider } from './ai.provider';
import { GeminiProvider } from './gemini.provider';
import { MockProvider } from './mock.provider';

@Global()
@Module({
  providers: [
    {
      provide: AiProvider,
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) =>
        (cfg.get('AI_PROVIDER') ?? 'gemini') === 'mock' ? new MockProvider() : new GeminiProvider(cfg),
    },
  ],
  exports: [AiProvider],
})
export class AiModule {}
