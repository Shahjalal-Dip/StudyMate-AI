import { BadRequestException, Injectable } from '@nestjs/common';
import { AiProvider } from '../ai/ai.provider';
import { DocumentsService } from './documents.service';
import { RetrievalService } from './retrieval.service';
import { SummaryDto } from './summary.dto';

const MAX_CONTEXT_CHARS = 40_000;
const LEVELS = {
  brief: 'A brief summary: 4 to 6 bullet points, under 120 words total.',
  standard: 'A standard summary: a one-sentence overview followed by 6 to 10 bullet points grouped under short headings. About 250 words.',
  detailed: 'A detailed study summary: an overview paragraph, then sections with headings covering every major topic, key definitions, and important facts. About 600 words.',
};

@Injectable()
export class SummaryService {
  constructor(private docs: DocumentsService, private retrieval: RetrievalService, private ai: AiProvider) {}

  async summarize(userId: string, documentId: string, dto: SummaryDto) {
    const doc = await this.docs.getReady(userId, documentId);
    if (dto.pageFrom && dto.pageTo && dto.pageFrom > dto.pageTo) throw new BadRequestException('pageFrom must not be greater than pageTo.');
    const level = dto.level ?? 'standard';
    const { chunks, truncated } = await this.retrieval.spread(documentId, MAX_CONTEXT_CHARS, dto.pageFrom, dto.pageTo);
    if (!chunks.length) throw new BadRequestException('No text was found in that page range.');

    const summary = await this.ai.generate({
      task: 'summary',
      system:
        'You are a study assistant. Summarize ONLY the document excerpts you are given. ' +
        'Do not add facts from outside the excerpts. Cite the page for key points as [p. N]. Write in the same language as the excerpts.',
      prompt: `${LEVELS[level]}\n\nDocument: ${doc.fileName}\n\nExcerpts:\n${RetrievalService.formatContext(chunks)}`,
    });
    return {
      documentId,
      level,
      pageFrom: dto.pageFrom ?? null,
      pageTo: dto.pageTo ?? null,
      truncated, // true when a very long text was sampled evenly to fit the model limits
      summary,
    };
  }
}
