import { HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiProvider, EmbedTask, GenerateRequest } from './ai.provider';
import { EMBEDDING_DIMENSIONS } from '../entities';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const EMBED_BATCH = 50;
// "-latest" is a documented alias Google keeps pointed at the current Flash model, so a retirement
// of one specific version (as happened to 2.5 Flash) does not break the app.
const DEFAULT_MODEL = 'gemini-flash-latest';
// Used automatically when the main model is overloaded (503/429) or has been retired (404).
const DEFAULT_FALLBACK_MODEL = 'gemini-flash-lite-latest';
const MAX_RETRIES = 4; // waits ~1.5s, 3s, 6s, 12s (plus jitter) before giving up

function normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class GeminiProvider extends AiProvider {
  readonly name = 'gemini';
  private readonly log = new Logger(GeminiProvider.name);
  private readonly apiKey: string;
  private readonly model: string;
  private readonly embedModel: string;
  private readonly fallbackModel: string;

  constructor(cfg: ConfigService) {
    super();
    this.apiKey = cfg.get<string>('GEMINI_API_KEY') ?? '';
    this.model = cfg.get<string>('GEMINI_MODEL') ?? DEFAULT_MODEL;
    this.embedModel = cfg.get<string>('GEMINI_EMBEDDING_MODEL') ?? 'gemini-embedding-001';
    this.fallbackModel = cfg.get<string>('GEMINI_FALLBACK_MODEL') ?? DEFAULT_FALLBACK_MODEL;
    if (!this.apiKey) this.log.warn('GEMINI_API_KEY is not set. AI features will return 503 until it is configured.');
  }

  async embed(texts: string[], task: EmbedTask): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH) {
      const batch = texts.slice(i, i + EMBED_BATCH);
      const body = {
        requests: batch.map((text) => ({
          model: `models/${this.embedModel}`,
          content: { parts: [{ text }] },
          taskType: task === 'QUERY' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      };
      const data = await this.post(`${BASE}/models/${this.embedModel}:batchEmbedContents`, body);
      const embeddings: { values: number[] }[] = data?.embeddings ?? [];
      if (embeddings.length !== batch.length) throw new HttpException('Embedding service returned an unexpected response.', HttpStatus.BAD_GATEWAY);
      // Truncated embeddings are not unit length; normalise so cosine distance behaves well.
      out.push(...embeddings.map((e) => normalize(e.values)));
    }
    return out;
  }

  async generate(req: GenerateRequest): Promise<string> {
    try {
      return await this.generateWith(this.model, req);
    } catch (e: any) {
      // Overloaded or retired main model: try the fallback model once before failing the request.
      if (e?.fallbackable && this.fallbackModel && this.fallbackModel !== this.model) {
        this.log.warn(`Main model "${this.model}" unavailable; falling back to "${this.fallbackModel}".`);
        return this.generateWith(this.fallbackModel, req);
      }
      throw e;
    }
  }

  private async generateWith(model: string, req: GenerateRequest): Promise<string> {
    const body: any = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: { temperature: req.task === 'quiz' ? 0.6 : 0.2 },
    };
    if (req.json) body.generationConfig.responseMimeType = 'application/json';
    const data = await this.post(`${BASE}/models/${model}:generateContent`, body);
    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((p: any) => p.text ?? '').join('').trim();
    if (!text) {
      const reason = data?.promptFeedback?.blockReason ?? candidate?.finishReason ?? 'unknown';
      throw new HttpException(`The AI model returned no answer (reason: ${reason}). Try rephrasing.`, HttpStatus.BAD_GATEWAY);
    }
    return text;
  }

  /** POST with retry and exponential backoff on transient errors (429 / 5xx / network). */
  private async post(url: string, body: unknown, attempt = 0): Promise<any> {
    if (!this.apiKey) throw new ServiceUnavailableException('The AI provider is not configured (missing GEMINI_API_KEY).');
    const backoff = () => sleep(1500 * 2 ** attempt + Math.floor(Math.random() * 400));
    const fail = (message: string, status: number, fallbackable = false) =>
      Object.assign(new HttpException(message, status), { fallbackable });

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e: any) {
      if (attempt < MAX_RETRIES) { await backoff(); return this.post(url, body, attempt + 1); }
      throw fail(`Could not reach the AI service: ${e?.message ?? 'network error'}`, HttpStatus.BAD_GATEWAY);
    }
    if (res.ok) return res.json();

    const detail = await res.text().catch(() => '');
    this.log.warn(`Gemini ${res.status} (attempt ${attempt + 1}/${MAX_RETRIES + 1}): ${detail.slice(0, 200).replace(/\s+/g, ' ')}`);
    const transient = res.status === 429 || res.status >= 500;
    if (transient && attempt < MAX_RETRIES) {
      await backoff();
      return this.post(url, body, attempt + 1);
    }
    if (res.status === 404) {
      const model = /models\/([^:/?]+)/.exec(url)?.[1] ?? 'unknown';
      throw fail(
        `The AI model "${model}" is not available (it may have been retired). Set GEMINI_MODEL / GEMINI_EMBEDDING_MODEL in backend/.env to a current model, e.g. gemini-flash-latest, then restart the API. Run "npm run check:ai" to test.`,
        HttpStatus.BAD_GATEWAY,
        true,
      );
    }
    if (res.status === 429) throw fail('The AI service quota or rate limit was reached. Wait a minute and try again.', HttpStatus.TOO_MANY_REQUESTS, true);
    if (res.status === 400 || res.status === 403) throw fail('The AI service rejected the request. Check GEMINI_API_KEY and model names.', HttpStatus.BAD_GATEWAY);
    throw fail("Google's AI service is busy right now. Wait a few seconds and try again.", HttpStatus.BAD_GATEWAY, true);
  }
}
