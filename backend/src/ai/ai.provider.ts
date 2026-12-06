export type EmbedTask = 'DOCUMENT' | 'QUERY';
export type GenerateTask = 'chat' | 'summary' | 'quiz';

export interface GenerateRequest {
  task: GenerateTask;
  system: string;
  prompt: string;
  /** Ask the model for strict JSON output */
  json?: boolean;
}

/**
 * Everything the app needs from an LLM provider. Swapping providers
 * (Gemini, OpenAI, a local model) only means writing another class.
 */
export abstract class AiProvider {
  abstract readonly name: string;
  abstract embed(texts: string[], task: EmbedTask): Promise<number[][]>;
  abstract generate(req: GenerateRequest): Promise<string>;
}
