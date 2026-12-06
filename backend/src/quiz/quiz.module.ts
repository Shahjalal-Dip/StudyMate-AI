import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentsModule } from '../documents/documents.module';
import { Quiz, QuizAttempt, QuizQuestion } from '../entities';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';

@Module({
  imports: [TypeOrmModule.forFeature([Quiz, QuizQuestion, QuizAttempt]), DocumentsModule],
  controllers: [QuizController],
  providers: [QuizService],
})
export class QuizModule {}
