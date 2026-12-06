export interface PageText { page: number; text: string }
export interface TextChunk { page: number; index: number; text: string }

/** Normalise raw PDF text: join hyphenated line breaks, collapse soft wraps, strip control chars. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r/g, '')
    .replace(/-\n(?=[a-z])/g, '')       // "exam-\nple" -> "example"
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n\n')
    .replace(/(?<!\n)\n(?!\n)/g, ' ')    // single newline = soft wrap
    .trim();
}

/**
 * Split each page into overlapping chunks. Chunks never cross page boundaries,
 * so every chunk keeps an exact page number for citations.
 */
export function chunkPages(pages: PageText[], size = 1200, overlap = 150): TextChunk[] {
  if (overlap >= size) throw new Error('overlap must be smaller than size');
  const chunks: TextChunk[] = [];
  let index = 0;
  for (const { page, text: raw } of pages) {
    const text = cleanText(raw);
    if (text.length < 20) continue; // skip empty / near-empty pages
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + size, text.length);
      if (end < text.length) {
        // prefer to break at a paragraph / sentence / space inside the last quarter of the window
        const windowStart = start + Math.floor(size * 0.75);
        const slice = text.slice(windowStart, end);
        const breaks = [slice.lastIndexOf('\n\n'), slice.lastIndexOf('. '), slice.lastIndexOf(' ')];
        const best = breaks.find((b) => b >= 0);
        if (best !== undefined) end = windowStart + best + 1;
      }
      const piece = text.slice(start, end).trim();
      if (piece.length >= 20) chunks.push({ page, index: index++, text: piece });
      if (end >= text.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }
  return chunks;
}
