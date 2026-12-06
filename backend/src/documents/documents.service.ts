import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiProvider } from '../ai/ai.provider';
import { Document, DocumentChunk } from '../entities';
import { chunkPages } from './chunker';
import { PdfService } from './pdf.service';

const MAX_CHUNKS = 800; // protects the AI quota from huge uploads
const EMBED_BATCH = 50;

@Injectable()
export class DocumentsService implements OnModuleInit {
  private readonly log = new Logger(DocumentsService.name);
  private readonly maxPages: number;
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;

  constructor(
    @InjectRepository(Document) private docs: Repository<Document>,
    @InjectRepository(DocumentChunk) private chunks: Repository<DocumentChunk>,
    private pdf: PdfService,
    private ai: AiProvider,
    cfg: ConfigService,
  ) {
    this.maxPages = Number(cfg.get('MAX_PDF_PAGES') ?? 150);
    this.chunkSize = Number(cfg.get('CHUNK_SIZE') ?? 1200);
    this.chunkOverlap = Number(cfg.get('CHUNK_OVERLAP') ?? 150);
  }

  async onModuleInit() {
    const n = await this.recoverInterrupted();
    if (n) this.log.warn(`Marked ${n} interrupted document(s) as Failed after restart.`);
  }

  /**
   * Documents are processed in the background. If the server restarts mid-processing (normal on
   * free hosts) they would stay "Processing" forever. This runs a single API instance, so at boot
   * nothing can legitimately still be processing. Use a job queue if you ever scale to several instances.
   */
  async recoverInterrupted() {
    const r = await this.docs.update(
      { status: 'Processing' },
      { status: 'Failed', errorMessage: 'Processing was interrupted by a server restart.' },
    );
    return r.affected ?? 0;
  }

  async upload(userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Attach a PDF file in the "file" field.');
    // Check the real file signature, not just the client-supplied mimetype.
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw new BadRequestException('Only PDF files are supported.');
    // multer decodes filenames as latin1; restore UTF-8 names.
    const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 200);
    const doc = await this.docs.save(this.docs.create({ userId, fileName, status: 'Processing', errorMessage: null }));
    // Process in the background so the upload request returns immediately; the UI polls status.
    void this.process(doc.id, file.buffer);
    return doc;
  }

  private async process(documentId: string, buffer: Buffer) {
    try {
      const pages = await this.pdf.extractPages(buffer, this.maxPages);
      const chunks = chunkPages(pages, this.chunkSize, this.chunkOverlap);
      if (!chunks.length) throw new BadRequestException('No selectable text was found. Scanned PDFs (images of text) are not supported.');
      if (chunks.length > MAX_CHUNKS) throw new BadRequestException('This document is too large to process. Try a shorter PDF.');

      for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
        const batch = chunks.slice(i, i + EMBED_BATCH);
        const vectors = await this.ai.embed(batch.map((c) => c.text), 'DOCUMENT');
        await this.chunks.insert(
          batch.map((c, j) => ({ documentId, pageNumber: c.page, chunkIndex: c.index, text: c.text, embedding: vectors[j] })),
        );
      }
      await this.docs.update(documentId, { status: 'Ready', pageCount: pages.length, chunkCount: chunks.length, errorMessage: null });
      this.log.log(`Document ${documentId} ready: ${pages.length} pages, ${chunks.length} chunks`);
    } catch (e: any) {
      this.log.error(`Document ${documentId} failed: ${e?.message}`);
      await this.chunks.delete({ documentId }).catch(() => undefined);
      const message = e?.response?.message ?? e?.message ?? 'Processing failed.';
      await this.docs.update(documentId, { status: 'Failed', errorMessage: String(Array.isArray(message) ? message[0] : message).slice(0, 500) });
    }
  }

  list(userId: string) {
    return this.docs.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  /** Ownership check: a document that exists but belongs to someone else is reported as not found. */
  async getOwned(userId: string, id: string) {
    const doc = await this.docs.findOne({ where: { id, userId } });
    if (!doc) throw new NotFoundException('Document not found.');
    return doc;
  }

  async getReady(userId: string, id: string) {
    const doc = await this.getOwned(userId, id);
    if (doc.status === 'Processing') throw new ConflictException('This document is still being processed. Try again in a moment.');
    if (doc.status === 'Failed') throw new BadRequestException(`This document could not be processed: ${doc.errorMessage ?? 'unknown error'}`);
    return doc;
  }

  async remove(userId: string, id: string) {
    const doc = await this.getOwned(userId, id);
    await this.docs.remove(doc); // chunks, conversations and quizzes cascade
  }
}
