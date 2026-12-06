import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { DocumentChunk } from './document-chunk.entity';

export type DocumentStatus = 'Processing' | 'Ready' | 'Failed';

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @Column({ name: 'file_name' }) fileName: string;
  @Column({ name: 'page_count', default: 0 }) pageCount: number;
  @Column({ name: 'chunk_count', default: 0 }) chunkCount: number;
  @Column({ default: 'Processing' }) status: DocumentStatus;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage: string | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @OneToMany(() => DocumentChunk, (c) => c.document) chunks: DocumentChunk[];
}
