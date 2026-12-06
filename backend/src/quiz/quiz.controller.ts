import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { CreateQuizDto, SubmitQuizDto } from './quiz.dto';
import { QuizService } from './quiz.service';

@ApiTags('quizzes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class QuizController {
  constructor(private quizzes: QuizService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('documents/:id/quizzes')
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateQuizDto) {
    return this.quizzes.create(user.id, id, dto);
  }

  @Get('quizzes')
  list(@CurrentUser() user: AuthUser, @Query('documentId') documentId?: string) { return this.quizzes.list(user.id, documentId); }

  @Get('quizzes/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.quizzes.get(user.id, id); }

  @Post('quizzes/:id/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubmitQuizDto) {
    return this.quizzes.submit(user.id, id, dto);
  }

  @Delete('quizzes/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.quizzes.remove(user.id, id); }
}
