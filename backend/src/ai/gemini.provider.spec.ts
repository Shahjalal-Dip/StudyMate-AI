import { ConfigService } from '@nestjs/config';
import { GeminiProvider } from './gemini.provider';

const cfg = (o: Record<string, string> = {}) =>
  new ConfigService({ GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-test', GEMINI_EMBEDDING_MODEL: 'embed-test', ...o });

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('GeminiProvider', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.useRealTimers(); });

  it('sends embedding requests with task type + 768 dims and returns unit vectors', async () => {
    const spy = jest.fn().mockImplementation(() => json(200, { embeddings: [{ values: [3, 4] }, { values: [0, 2] }] }));
    global.fetch = spy as any;
    const out = await new GeminiProvider(cfg()).embed(['a', 'b'], 'QUERY');

    const [url, init] = spy.mock.calls[0];
    expect(url).toContain('/models/embed-test:batchEmbedContents');
    expect(init.headers['x-goog-api-key']).toBe('test-key');
    expect(url).not.toContain('test-key'); // key travels in a header, never in the URL
    const body = JSON.parse(init.body);
    expect(body.requests).toHaveLength(2);
    expect(body.requests[0]).toMatchObject({ taskType: 'RETRIEVAL_QUERY', outputDimensionality: 768 });
    expect(out[0]).toEqual([0.6, 0.8]);
    expect(out[1]).toEqual([0, 1]);
  });

  it('uses RETRIEVAL_DOCUMENT for stored chunks and batches large inputs', async () => {
    const spy = jest.fn().mockImplementation((_u: string, init: any) => {
      const n = JSON.parse(init.body).requests.length;
      return json(200, { embeddings: Array.from({ length: n }, () => ({ values: [1, 0] })) });
    });
    global.fetch = spy as any;
    const out = await new GeminiProvider(cfg()).embed(Array.from({ length: 120 }, (_, i) => `t${i}`), 'DOCUMENT');
    expect(out).toHaveLength(120);
    expect(spy).toHaveBeenCalledTimes(3); // 50 + 50 + 20
    expect(JSON.parse(spy.mock.calls[0][1].body).requests[0].taskType).toBe('RETRIEVAL_DOCUMENT');
  });

  it('generates text with a system instruction and optional JSON mode', async () => {
    const spy = jest.fn().mockImplementation(() => json(200, { candidates: [{ content: { parts: [{ text: 'Hello ' }, { text: 'world' }] } }] }));
    global.fetch = spy as any;
    const text = await new GeminiProvider(cfg()).generate({ task: 'quiz', system: 'sys', prompt: 'prompt', json: true });
    expect(text).toBe('Hello world');
    const body = JSON.parse(spy.mock.calls[0][1].body);
    expect(spy.mock.calls[0][0]).toContain('/models/gemini-test:generateContent');
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('reports a blocked / empty answer clearly', async () => {
    global.fetch = (() => json(200, { candidates: [], promptFeedback: { blockReason: 'SAFETY' } })) as any;
    await expect(new GeminiProvider(cfg()).generate({ task: 'chat', system: 's', prompt: 'p' })).rejects.toThrow(/SAFETY/);
  });

  it('retries transient 503s and then succeeds', async () => {
    jest.useFakeTimers();
    const spy = jest.fn()
      .mockImplementationOnce(() => json(503, {}))
      .mockImplementationOnce(() => json(200, { candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
    global.fetch = spy as any;
    const p = new GeminiProvider(cfg()).generate({ task: 'chat', system: 's', prompt: 'p' });
    await jest.advanceTimersByTimeAsync(5000);
    await expect(p).resolves.toBe('ok');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('turns persistent 429s into a friendly quota error (HTTP 429)', async () => {
    jest.useFakeTimers();
    global.fetch = (() => json(429, { error: 'quota' })) as any;
    const p = new GeminiProvider(cfg({ GEMINI_FALLBACK_MODEL: 'gemini-test' })).generate({ task: 'chat', system: 's', prompt: 'p' });
    const assertion = expect(p).rejects.toMatchObject({ status: 429 });
    await jest.advanceTimersByTimeAsync(120_000);
    await assertion;
  });

  it('does not retry bad requests and hides provider details from the client', async () => {
    const spy = jest.fn().mockImplementation(() => json(400, { error: { message: 'API key not valid: test-key' } }));
    global.fetch = spy as any;
    const err: any = await new GeminiProvider(cfg()).generate({ task: 'chat', system: 's', prompt: 'p' }).catch((e) => e);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(err.status).toBe(502);
    expect(err.message).not.toContain('test-key');
  });

  it('falls back to the lighter model when the main one stays overloaded', async () => {
    jest.useFakeTimers();
    const spy = jest.fn().mockImplementation((url: string) =>
      url.includes('/models/gemini-test:') ? json(503, { error: { status: 'UNAVAILABLE' } })
        : json(200, { candidates: [{ content: { parts: [{ text: 'from fallback' }] } }] }));
    global.fetch = spy as any;
    const p = new GeminiProvider(cfg({ GEMINI_FALLBACK_MODEL: 'gemini-lite-test' })).generate({ task: 'chat', system: 's', prompt: 'p' });
    await jest.advanceTimersByTimeAsync(120_000);
    await expect(p).resolves.toBe('from fallback');
    const urls = spy.mock.calls.map((c) => c[0] as string);
    expect(urls.filter((u) => u.includes('/models/gemini-test:'))).toHaveLength(5); // 1 try + 4 retries
    expect(urls[urls.length - 1]).toContain('/models/gemini-lite-test:generateContent');
  });

  it('switches to the fallback immediately when the main model was retired (404)', async () => {
    const spy = jest.fn().mockImplementation((url: string) =>
      url.includes('/models/gemini-old:') ? json(404, { error: { message: 'not found' } })
        : json(200, { candidates: [{ content: { parts: [{ text: 'recovered' }] } }] }));
    global.fetch = spy as any;
    const text = await new GeminiProvider(cfg({ GEMINI_MODEL: 'gemini-old', GEMINI_FALLBACK_MODEL: 'gemini-new' })).generate({ task: 'chat', system: 's', prompt: 'p' });
    expect(text).toBe('recovered');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does not use a fallback for bad requests (400)', async () => {
    const spy = jest.fn().mockImplementation(() => json(400, {}));
    global.fetch = spy as any;
    await expect(new GeminiProvider(cfg()).generate({ task: 'chat', system: 's', prompt: 'p' })).rejects.toMatchObject({ status: 502 });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('explains a retired / unknown model by name and does not retry', async () => {
    const spy = jest.fn().mockImplementation(() => json(404, { error: { message: 'models/gemini-2.5-flash is not found' } }));
    global.fetch = spy as any;
    const err: any = await new GeminiProvider(cfg({ GEMINI_MODEL: 'gemini-2.5-flash', GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash' })).generate({ task: 'chat', system: 's', prompt: 'p' }).catch((e) => e);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(err.status).toBe(502);
    expect(err.message).toContain('gemini-2.5-flash');
    expect(err.message).toMatch(/GEMINI_MODEL/);
  });

  it('defaults to the gemini-flash-latest alias', async () => {
    const spy = jest.fn().mockImplementation(() => json(200, { candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
    global.fetch = spy as any;
    await new GeminiProvider(new ConfigService({ GEMINI_API_KEY: 'k' })).generate({ task: 'chat', system: 's', prompt: 'p' });
    expect(spy.mock.calls[0][0]).toContain('/models/gemini-flash-latest:generateContent');
  });

  it('returns 503 when no API key is configured', async () => {
    await expect(new GeminiProvider(cfg({ GEMINI_API_KEY: '' })).embed(['x'], 'QUERY')).rejects.toMatchObject({ status: 503 });
  });
});
