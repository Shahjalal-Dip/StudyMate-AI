import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Document } from './document.entity';

export interface SourceRef {
  chunkId: string;
  page: number;
  excerpt: string;
  distance: number;
}

@Entity('conversations')
export class Conversation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @Index() @Column({ name: 'document_id', type: 'uuid' }) documentId: string;
  @ManyToOne(() => Document, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'document_id' })
  document: Document;
  @Column() title: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @OneToMany(() => Message, (m) => m.conversation) messages: Message[];
}

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'conversation_id', type: 'uuid' }) conversationId: string;
  @ManyToOne(() => Conversation, (c) => c.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;
  @Column() role: 'user' | 'assistant';
  @Column({ type: 'text' }) content: string;
  @Column({ type: 'jsonb', nullable: true }) sources: SourceRef[] | null;
  /** false when the document did not contain an answer */
  @Column({ default: true }) grounded: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
