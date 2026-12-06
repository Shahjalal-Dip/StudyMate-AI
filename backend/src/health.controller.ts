import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AiProvider } from './ai/ai.provider';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private ds: DataSource, private ai: AiProvider) {}
  /** Cheap check with NO database call. Use this for host health checks and uptime pingers so a
   *  scale-to-zero database (e.g. Neon free) is not kept awake and drained of its monthly compute. */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Full check, including the database. */
  @Get()
  async health() {
    await this.ds.query('SELECT 1');
    return { status: 'ok', aiProvider: this.ai.name };
  }
}
