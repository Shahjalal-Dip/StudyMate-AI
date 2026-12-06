// Verifies your Gemini key and model names BEFORE you demo:  npm run check:ai
require('dotenv').config();

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const key = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-lite-latest';
const embedModel = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
const ok = (m) => console.log(`  \u2714 ${m}`);
const bad = (m) => console.log(`  \u2718 ${m}`);

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  console.log('StudyMate AI check');
  if (!key) { bad('GEMINI_API_KEY is empty. Put your key in backend/.env (get one at https://aistudio.google.com/apikey).'); process.exit(1); }
  let failed = false;

  const list = await call('GET', '/models?pageSize=200');
  if (list.status !== 200) {
    bad(`Could not list models (HTTP ${list.status}): ${list.data?.error?.message ?? 'unknown error'}. The API key is probably invalid.`);
    process.exit(1);
  }
  ok('API key accepted');
  const models = list.data.models ?? [];
  const gen = models.filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
  const flashy = gen.filter((n) => /flash/.test(n) && !/(image|tts|live|audio|native|robotics|computer|thinking-exp)/.test(n));
  console.log(`  Text models available to your key (flash family): ${flashy.slice(0, 12).join(', ') || '(none found)'}`);

  const g = await call('POST', `/models/${model}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }] });
  if (g.status === 200) ok(`GEMINI_MODEL "${model}" works`);
  else { failed = true; bad(`GEMINI_MODEL "${model}" failed (HTTP ${g.status}): ${g.data?.error?.message ?? ''}`); console.log(`    Set GEMINI_MODEL in backend/.env to one of the models listed above, e.g. gemini-flash-latest.`); }

  const f = await call('POST', `/models/${fallbackModel}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }] });
  if (f.status === 200) ok(`GEMINI_FALLBACK_MODEL "${fallbackModel}" works`);
  else console.log(`  ! GEMINI_FALLBACK_MODEL "${fallbackModel}" did not respond (HTTP ${f.status}). Not fatal, but there will be no automatic fallback when the main model is busy.`);

  const e = await call('POST', `/models/${embedModel}:embedContent`, { content: { parts: [{ text: 'hello' }] }, taskType: 'RETRIEVAL_QUERY', outputDimensionality: 768 });
  const len = e.data?.embedding?.values?.length;
  if (e.status === 200 && len === 768) ok(`GEMINI_EMBEDDING_MODEL "${embedModel}" works (768 dimensions)`);
  else { failed = true; bad(`GEMINI_EMBEDDING_MODEL "${embedModel}" failed (HTTP ${e.status}${len ? `, got ${len} dimensions` : ''}): ${e.data?.error?.message ?? ''}`); }

  console.log(failed ? '\nFix the items marked \u2718, restart the API, and run this again.' : '\nAll good. Restart the API if it was already running.');
  process.exit(failed ? 1 : 0);
})().catch((err) => { bad(`Network error: ${err.message}`); process.exit(1); });
