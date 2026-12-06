import { User } from './user.entity';
import { Document } from './document.entity';
import { DocumentChunk } from './document-chunk.entity';
import { Conversation, Message } from './conversation.entity';
import { Quiz, QuizQuestion, QuizAttempt } from './quiz.entity';

export * from './user.entity';
export * from './document.entity';
export * from './document-chunk.entity';
export * from './conversation.entity';
export * from './quiz.entity';

export const ALL_ENTITIES = [User, Document, DocumentChunk, Conversation, Message, Quiz, QuizQuestion, QuizAttempt];
