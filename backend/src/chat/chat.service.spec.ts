import { isFollowUp } from './chat.service';

describe('isFollowUp', () => {
  it.each(['Where does it happen?', 'Why?', 'Give me an example of that', 'Can you explain more'])('treats "%s" as a follow-up', (q) => {
    expect(isFollowUp(q)).toBe(true);
  });
  it.each(['Explain blockchain consensus algorithms', 'What is DNA replication?', 'Define the Krebs cycle'])('treats "%s" as standalone', (q) => {
    expect(isFollowUp(q)).toBe(false);
  });
  it('never treats a long question as a follow-up', () => {
    expect(isFollowUp('Why does the Calvin cycle need ATP and NADPH from the light reactions in chloroplasts')).toBe(false);
  });
});
