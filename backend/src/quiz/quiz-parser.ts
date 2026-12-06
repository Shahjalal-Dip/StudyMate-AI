export interface ParsedQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  page: number;
}

/** Fisher-Yates shuffle that keeps track of where the correct answer ends up. */
export function shuffleOptions(options: string[], correctIndex: number, rand: () => number = Math.random) {
  const idx = options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return { options: idx.map((i) => options[i]), correctIndex: idx.indexOf(correctIndex) };
}

/**
 * Turn the model's raw reply into validated questions. LLMs sometimes wrap JSON in
 * code fences or add prose, so we extract the JSON and then check every field.
 * Invalid questions are dropped, never repaired by guessing.
 */
export function parseQuestions(raw: string, allowedPages: number[]): ParsedQuestion[] {
  const cleaned = raw.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.search(/[\[{]/);
  if (start < 0) return [];
  let data: any;
  try {
    data = JSON.parse(cleaned.slice(start, Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']')) + 1));
  } catch {
    return [];
  }
  const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.questions) ? data.questions : [];
  const pages = new Set(allowedPages);
  const out: ParsedQuestion[] = [];
  for (const q of list) {
    const question = typeof q?.question === 'string' ? q.question.trim() : '';
    const options = Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o ?? '').trim()) : [];
    const ci = q?.correctIndex;
    const explanation = typeof q?.explanation === 'string' ? q.explanation.trim() : '';
    const valid =
      question.length > 5 &&
      options.length === 4 &&
      options.every((o: string) => o.length > 0) &&
      new Set(options.map((o: string) => o.toLowerCase())).size === 4 &&
      Number.isInteger(ci) && ci >= 0 && ci <= 3 &&
      explanation.length > 0;
    if (!valid) continue;
    const page = Number(q.page);
    out.push({ question, options, correctIndex: ci, explanation, page: pages.has(page) ? page : allowedPages[0] ?? 0 });
  }
  return out;
}
