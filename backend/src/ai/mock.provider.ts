import { Injectable, Logger } from '@nestjs/common';
import { AiProvider, EmbedTask, GenerateRequest } from './ai.provider';
import { EMBEDDING_DIMENSIONS } from '../entities';

const STOP = new Set('a an the is are was were be been of in on at to for and or but with by as from that this it its what which who how why when where do does did can could should would about into than then there their they them you your we our i not no'.split(' '));

/**
 * OFFLINE TEST PROVIDER. It is NOT an AI model.
 * Embeddings are hashed bag-of-words vectors, and "generated" text is assembled
 * from the retrieved excerpts. It exists so the whole pipeline (upload, chunking,
 * pgvector retrieval, citations, quiz grading) can be tested without an API key.
 * Enable only with AI_PROVIDER=mock.
 */
@Injectable()
export class MockProvider extends AiProvider {
  readonly name = 'mock';
  private readonly log = new Logger(MockProvider.name);
  constructor() {
    super();
    this.log.warn('AI_PROVIDER=mock: answers are NOT produced by an AI model. For tests only.');
  }

  async embed(texts: string[], _task: EmbedTask): Promise<number[][]> {
    return texts.map((t) => {
      const v = new Array(EMBEDDING_DIMENSIONS).fill(0);
      for (const w of t.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
        if (STOP.has(w) || w.length < 3) continue;
        let h = 2166136261;
        for (let i = 0; i < w.length; i++) { h ^= w.charCodeAt(i); h = Math.imul(h, 16777619); }
        v[Math.abs(h) % EMBEDDING_DIMENSIONS] += 1;
      }
      const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
      return v.map((x) => x / n);
    });
  }

  async generate(req: GenerateRequest): Promise<string> {
    const excerptBlock = req.prompt.split('Excerpts:\n').pop() ?? '';
    const excerpts = [...excerptBlock.matchAll(/\[p\. (\d+)\]\s*([\s\S]*?)(?=\n\[p\. \d+\]|\n={3,}|$)/g)].map((m) => ({
      page: Number(m[1]),
      text: m[2].trim().replace(/\s+/g, ' '),
    }));
    if (req.task === 'chat') {
      const first = excerpts[0];
      return first ? `[MOCK] According to the document: ${first.text.slice(0, 220)} [p. ${first.page}]` : 'NOT_IN_DOCUMENT';
    }
    if (req.task === 'summary') {
      return '[MOCK SUMMARY]\n' + excerpts.slice(0, 5).map((e) => `- ${e.text.slice(0, 120)} [p. ${e.page}]`).join('\n');
    }
    const count = Number(/exactly (\d+) questions/i.exec(req.prompt)?.[1] ?? 3);
    const pool = excerpts.length ? excerpts : [{ page: 1, text: 'No content available.' }];
    const qs = Array.from({ length: count }, (_, i) => {
      const e = pool[i % pool.length];
      const correct = e.text.slice(0, 80);
      const distractors = ['It is not discussed anywhere in the document.', 'It contradicts the main argument.', 'It only appears in the appendix.'];
      const options = [...distractors];
      const ci = i % 4;
      options.splice(ci, 0, correct);
      return { question: `Which statement appears on page ${e.page}? (#${i + 1})`, options, correctIndex: ci, explanation: `Page ${e.page} says: ${correct}`, page: e.page };
    });
    return JSON.stringify({ questions: qs });
  }
}
