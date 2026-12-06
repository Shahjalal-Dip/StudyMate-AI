import { chunkPages, cleanText } from './chunker';

describe('cleanText', () => {
  it('joins hyphenated line breaks and soft wraps', () => {
    expect(cleanText('exam-\nple of a\nsoft wrap')).toBe('example of a soft wrap');
  });
  it('keeps paragraph breaks', () => {
    expect(cleanText('one\n\n\n\ntwo')).toBe('one\n\ntwo');
  });
});

describe('chunkPages', () => {
  const sentence = 'Photosynthesis converts light energy into chemical energy. ';

  it('keeps short pages as a single chunk with the right page number', () => {
    const chunks = chunkPages([{ page: 3, text: sentence }]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].page).toBe(3);
  });

  it('skips empty pages', () => {
    expect(chunkPages([{ page: 1, text: '   ' }, { page: 2, text: 'x' }])).toHaveLength(0);
  });

  it('splits long pages with overlap and never crosses pages', () => {
    const long = sentence.repeat(60); // ~3500 chars
    const chunks = chunkPages([{ page: 1, text: long }, { page: 2, text: long }], 1000, 100);
    expect(chunks.length).toBeGreaterThan(6);
    expect(chunks.every((c) => c.text.length <= 1000)).toBe(true);
    expect(new Set(chunks.map((c) => c.page))).toEqual(new Set([1, 2]));
    // indexes are sequential across the whole document
    expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
    // consecutive chunks on a page overlap
    const p1 = chunks.filter((c) => c.page === 1);
    const tail = p1[0].text.slice(-40);
    expect(p1[1].text.includes(tail.trim().split(' ').slice(-3).join(' '))).toBe(true);
  });

  it('always terminates, even with pathological input', () => {
    const chunks = chunkPages([{ page: 1, text: 'a'.repeat(5000) }], 500, 400);
    expect(chunks.length).toBeGreaterThan(0);
  });

  it('rejects overlap >= size', () => {
    expect(() => chunkPages([], 100, 100)).toThrow();
  });
});
