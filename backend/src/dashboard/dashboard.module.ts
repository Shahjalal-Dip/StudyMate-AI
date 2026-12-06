import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Conversation, Document, Quiz, QuizAttempt } from '../entities';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [TypeOrmModule.forFeature([Document, Conversation, Quiz, QuizAttempt])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
