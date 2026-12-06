import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Document } from './document.entity';

export const EMBEDDING_DIMENSIONS = 768;

/** pgvector accepts the text form "[0.1,0.2,...]". We never read embeddings back (select: false). */
const vectorTransformer = {
  to: (v: number[] | null) => (v ? `[${v.join(',')}]` : null),
  from: (v: string | null) => v,
};

@Entity('document_chunks')
export class DocumentChunk {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'document_id', type: 'uuid' }) documentId: string;
  @ManyToOne(() => Document, (d) => d.chunks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'document_id' })
  document: Document;
  @Column({ name: 'page_number' }) pageNumber: number;
  @Column({ name: 'chunk_index' }) chunkIndex: number;
  @Column({ type: 'text' }) text: string;
  @Column({
    type: 'vector' as any,
    length: EMBEDDING_DIMENSIONS,
    select: false,
    nullable: true,
    transformer: vectorTransformer,
  })
  embedding: number[] | null;
}
