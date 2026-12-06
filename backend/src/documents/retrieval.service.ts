import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AiProvider } from '../ai/ai.provider';

export interface RetrievedChunk {
  id: string;
  page: number;
  text: string;
  distance: number;
}

@Injectable()
export class RetrievalService {
  private readonly topK: number;
  private readonly maxDistance: number;

  constructor(@InjectDataSource() private ds: DataSource, private ai: AiProvider, cfg: ConfigService) {
    this.topK = Number(cfg.get('RETRIEVAL_TOP_K') ?? 5);
    this.maxDistance = Number(cfg.get('RETRIEVAL_MAX_DISTANCE') ?? 0.55);
  }

  /** Semantic search inside ONE document. Chunks farther than maxDistance are dropped. */
  async search(documentId: string, query: string, k = this.topK): Promise<RetrievedChunk[]> {
    const [vec] = await this.ai.embed([query], 'QUERY');
    const literal = `[${vec.join(',')}]`;
    const rows = await this.ds.query(
      `SELECT c.id, c.page_number AS page, c.text, (c.embedding <=> $1::vector) AS distance
         FROM document_chunks c
        WHERE c.document_id = $2 AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> $1::vector
        LIMIT $3`,
      [literal, documentId, k],
    );
    return rows
      .map((r: any) => ({ id: r.id, page: Number(r.page), text: r.text, distance: Number(r.distance) }))
      .filter((r: RetrievedChunk) => r.distance <= this.maxDistance);
  }

  /**
   * Chunks in reading order, optionally limited to a page range. If the text exceeds
   * maxChars, chunks are sampled evenly so the whole document is still represented.
   */
  async spread(documentId: string, maxChars: number, pageFrom?: number, pageTo?: number) {
    const rows: any[] = await this.ds.query(
      `SELECT id, page_number AS page, text FROM document_chunks
        WHERE document_id = $1 AND page_number >= $2 AND page_number <= $3
        ORDER BY page_number, chunk_index`,
      [documentId, pageFrom ?? 1, pageTo ?? 100000],
    );
    const all: RetrievedChunk[] = rows.map((r) => ({ id: r.id, page: Number(r.page), text: r.text, distance: 0 }));
    const total = all.reduce((s, c) => s + c.text.length, 0);
    if (total <= maxChars) return { chunks: all, truncated: false };
    const stride = Math.ceil(total / maxChars);
    return { chunks: all.filter((_, i) => i % stride === 0), truncated: true };
  }

  static formatContext(chunks: RetrievedChunk[]): string {
    return chunks.map((c) => `[p. ${c.page}] ${c.text}`).join('\n\n');
  }
}
