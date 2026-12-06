import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentsModule } from '../documents/documents.module';
import { Conversation, Message } from '../entities';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [TypeOrmModule.forFeature([Conversation, Message]), DocumentsModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
