import { parseQuestions, shuffleOptions } from './quiz-parser';

const good = { question: 'What does photosynthesis produce?', options: ['Glucose', 'Iron', 'Salt', 'Sand'], correctIndex: 0, explanation: 'It makes glucose.', page: 2 };

describe('parseQuestions', () => {
  it('parses plain JSON objects with a questions array', () => {
    expect(parseQuestions(JSON.stringify({ questions: [good] }), [1, 2])).toHaveLength(1);
  });
  it('parses fenced JSON arrays with surrounding prose', () => {
    const raw = 'Here you go:\n```json\n' + JSON.stringify([good]) + '\n```\nEnjoy!';
    expect(parseQuestions(raw, [2])).toHaveLength(1);
  });
  it('drops invalid questions instead of repairing them', () => {
    const bad = [
      { ...good, options: ['a', 'b', 'c'] },               // 3 options
      { ...good, correctIndex: 4 },                        // out of range
      { ...good, options: ['x', 'x', 'y', 'z'] },          // duplicate options
      { ...good, explanation: '' },                        // no explanation
      good,
    ];
    expect(parseQuestions(JSON.stringify(bad), [2])).toHaveLength(1);
  });
  it('falls back to a known page when the model invents one', () => {
    expect(parseQuestions(JSON.stringify([{ ...good, page: 999 }]), [4, 5])[0].page).toBe(4);
  });
  it('returns [] for garbage', () => {
    expect(parseQuestions('not json at all', [1])).toEqual([]);
    expect(parseQuestions('{"questions": [', [1])).toEqual([]);
  });
});

describe('shuffleOptions', () => {
  it('keeps the correct answer pointing at the same text', () => {
    const opts = ['A', 'B', 'C', 'D'];
    for (let ci = 0; ci < 4; ci++) {
      const r = shuffleOptions(opts, ci);
      expect(r.options[r.correctIndex]).toBe(opts[ci]);
      expect([...r.options].sort()).toEqual(opts);
    }
  });
});
