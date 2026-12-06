import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { ChatDto } from './chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ChatController {
  constructor(private chat: ChatService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('documents/:id/chat')
  @HttpCode(200)
  ask(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChatDto) {
    return this.chat.ask(user.id, id, dto);
  }

  @Get('documents/:id/conversations')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.chat.listForDocument(user.id, id); }

  @Get('conversations/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.chat.getConversation(user.id, id); }

  @Delete('conversations/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.chat.remove(user.id, id); }
}
