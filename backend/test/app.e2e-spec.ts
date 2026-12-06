process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://postgres:devpass@localhost:5432/studymate_test';
process.env.JWT_SECRET = 'test-secret-test-secret';
process.env.AI_PROVIDER = 'mock';
process.env.RETRIEVAL_MAX_DISTANCE = '0.93'; // the mock's bag-of-words vectors are less similar than real embeddings

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DocumentsService } from '../src/documents/documents.service';

const fx = (n: string) => readFileSync(join(__dirname, 'fixtures', n));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('StudyMate API (e2e, real PostgreSQL + pgvector, mock AI)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let ds: DataSource;
  let tokenA: string;
  let tokenB: string;
  let docId: string;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const server = () => app.getHttpServer();

  async function waitForStatus(token: string, id: string, want: string) {
    for (let i = 0; i < 60; i++) {
      const r = await request(server()).get(`/api/documents/${id}`).set(auth(token));
      if (r.body.status === want) return r.body;
      if (r.body.status === 'Failed' && want !== 'Failed') throw new Error(`Document failed: ${r.body.errorMessage}`);
      await sleep(250);
    }
    throw new Error(`Timed out waiting for status ${want}`);
  }

  beforeAll(async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await c.end();

    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
  });
  afterAll(async () => { await app?.close(); });

  describe('health & auth', () => {
    it('GET /health reports ok and the AI provider', async () => {
      const r = await request(server()).get('/api/health').expect(200);
      expect(r.body).toEqual({ status: 'ok', aiProvider: 'mock' });
    });

    it('rejects invalid registration input', async () => {
      await request(server()).post('/api/auth/register').send({ email: 'nope', password: 'longenough1' }).expect(400);
      await request(server()).post('/api/auth/register').send({ email: 'a@b.com', password: 'short' }).expect(400);
      await request(server()).post('/api/auth/register').send({ email: 'a@b.com', password: 'longenough1', admin: true }).expect(400); // unknown field
    });

    it('registers, blocks duplicates, logs in, and returns the profile', async () => {
      const reg = await request(server()).post('/api/auth/register').send({ email: 'Alice@Example.com', password: 'password123', name: 'Alice' }).expect(201);
      expect(reg.body.accessToken).toBeDefined();
      expect(reg.body.user.email).toBe('alice@example.com');
      expect(JSON.stringify(reg.body)).not.toContain('passwordHash');
      await request(server()).post('/api/auth/register').send({ email: 'alice@example.com', password: 'password123' }).expect(409);
      await request(server()).post('/api/auth/login').send({ email: 'alice@example.com', password: 'wrongpass1' }).expect(401);
      await request(server()).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'password123' }).expect(401);
      const login = await request(server()).post('/api/auth/login').send({ email: 'ALICE@example.com', password: 'password123' }).expect(200);
      tokenA = login.body.accessToken;
      const me = await request(server()).get('/api/auth/me').set(auth(tokenA)).expect(200);
      expect(me.body.email).toBe('alice@example.com');

      const regB = await request(server()).post('/api/auth/register').send({ email: 'bob@example.com', password: 'password123' }).expect(201);
      tokenB = regB.body.accessToken;
    });

    it('stores a bcrypt hash, never the plain password', async () => {
      const rows = await ds.query(`SELECT password_hash FROM users WHERE email='alice@example.com'`);
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
      expect(rows[0].password_hash).not.toContain('password123');
    });

    it('protects every private route', async () => {
      for (const path of ['/api/documents', '/api/dashboard', '/api/quizzes', '/api/auth/me']) {
        await request(server()).get(path).expect(401);
      }
      await request(server()).get('/api/documents').set({ Authorization: 'Bearer garbage' }).expect(401);
    });
  });

  describe('document upload & processing', () => {
    it('rejects a missing file and a fake PDF', async () => {
      await request(server()).post('/api/documents').set(auth(tokenA)).expect(400);
      await request(server()).post('/api/documents').set(auth(tokenA)).attach('file', fx('not-a-pdf.pdf'), 'fake.pdf').expect(400);
    });

    it('marks a PDF without selectable text as Failed with a clear message', async () => {
      const up = await request(server()).post('/api/documents').set(auth(tokenA)).attach('file', fx('blank.pdf'), 'blank.pdf').expect(201);
      expect(up.body.status).toBe('Processing');
      const done = await waitForStatus(tokenA, up.body.id, 'Failed');
      expect(done.errorMessage).toMatch(/No selectable text/i);
      await request(server()).delete(`/api/documents/${up.body.id}`).set(auth(tokenA)).expect(204);
    });

    it('extracts, chunks, and embeds a real PDF into pgvector', async () => {
      const up = await request(server()).post('/api/documents').set(auth(tokenA)).attach('file', fx('biology.pdf'), 'biology.pdf').expect(201);
      docId = up.body.id;
      const ready = await waitForStatus(tokenA, docId, 'Ready');
      expect(ready.pageCount).toBe(3);
      expect(ready.chunkCount).toBeGreaterThanOrEqual(3);

      const rows = await ds.query(`SELECT DISTINCT page_number FROM document_chunks WHERE document_id=$1 ORDER BY 1`, [docId]);
      expect(rows.map((r: any) => r.page_number)).toEqual([1, 2, 3]);
      const dims = await ds.query(`SELECT vector_dims(embedding) AS d FROM document_chunks WHERE document_id=$1 LIMIT 1`, [docId]);
      expect(dims[0].d).toBe(768);
    });

    it('lists only my documents', async () => {
      const a = await request(server()).get('/api/documents').set(auth(tokenA)).expect(200);
      expect(a.body.some((d: any) => d.id === docId)).toBe(true);
      const b = await request(server()).get('/api/documents').set(auth(tokenB)).expect(200);
      expect(b.body).toHaveLength(0);
    });
  });

  describe('grounded chat (RAG)', () => {
    let convId: string;

    it('answers from the document with page-numbered sources', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/chat`).set(auth(tokenA))
        .send({ question: 'What is photosynthesis and where does chlorophyll work?' }).expect(200);
      convId = r.body.conversationId;
      expect(r.body.message.grounded).toBe(true);
      expect(r.body.message.sources.length).toBeGreaterThan(0);
      expect(r.body.message.sources[0].page).toBe(1);
      expect(r.body.message.sources[0].excerpt).toMatch(/photosynthesis/i);
    });

    it('keeps conversation context for follow-ups', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/chat`).set(auth(tokenA))
        .send({ question: 'Where does it happen?', conversationId: convId }).expect(200);
      expect(r.body.conversationId).toBe(convId);
      const conv = await request(server()).get(`/api/conversations/${convId}`).set(auth(tokenA)).expect(200);
      expect(conv.body.messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    });

    it('refuses honestly when the document does not contain the answer', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/chat`).set(auth(tokenA))
        .send({ question: 'Explain blockchain consensus algorithms' }).expect(200);
      expect(r.body.message.grounded).toBe(false);
      expect(r.body.message.sources).toEqual([]);
      expect(r.body.message.content).toMatch(/couldn't find an answer/i);
    });

    it('validates input', async () => {
      await request(server()).post(`/api/documents/${docId}/chat`).set(auth(tokenA)).send({ question: '' }).expect(400);
      await request(server()).post(`/api/documents/not-a-uuid/chat`).set(auth(tokenA)).send({ question: 'hello there' }).expect(400);
    });

    it('lists conversations for the document', async () => {
      const r = await request(server()).get(`/api/documents/${docId}/conversations`).set(auth(tokenA)).expect(200);
      expect(r.body.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('summaries', () => {
    it('summarizes at each detail level', async () => {
      for (const level of ['brief', 'standard', 'detailed']) {
        const r = await request(server()).post(`/api/documents/${docId}/summary`).set(auth(tokenA)).send({ level }).expect(200);
        expect(r.body.level).toBe(level);
        expect(r.body.summary.length).toBeGreaterThan(20);
      }
    });
    it('limits a summary to a page range and validates it', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/summary`).set(auth(tokenA)).send({ pageFrom: 3, pageTo: 3 }).expect(200);
      expect(r.body.summary).toMatch(/\[p\. 3\]/);
      expect(r.body.summary).not.toMatch(/\[p\. 1\]/);
      await request(server()).post(`/api/documents/${docId}/summary`).set(auth(tokenA)).send({ pageFrom: 3, pageTo: 1 }).expect(400);
      await request(server()).post(`/api/documents/${docId}/summary`).set(auth(tokenA)).send({ level: 'huge' }).expect(400);
    });
  });

  describe('quizzes', () => {
    let quiz: any;

    it('generates a quiz without leaking the answers', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenA)).send({ numQuestions: 4, difficulty: 'hard' }).expect(201);
      quiz = r.body;
      expect(quiz.questions).toHaveLength(4);
      for (const q of quiz.questions) {
        expect(q.options).toHaveLength(4);
        expect(q).not.toHaveProperty('correctIndex');
        expect(q).not.toHaveProperty('explanation');
      }
      const again = await request(server()).get(`/api/quizzes/${quiz.id}`).set(auth(tokenA)).expect(200);
      expect(JSON.stringify(again.body)).not.toContain('correctIndex');
    });

    it('validates quiz options', async () => {
      await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenA)).send({ numQuestions: 99 }).expect(400);
      await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenA)).send({ difficulty: 'impossible' }).expect(400);
      await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenA)).send({ topic: 'blockchain consensus' }).expect(400);
    });

    it('grades answers, explains them, and records attempts', async () => {
      await request(server()).post(`/api/quizzes/${quiz.id}/submit`).set(auth(tokenA)).send({ answers: [0, 0] }).expect(400); // wrong length
      const skipped = await request(server()).post(`/api/quizzes/${quiz.id}/submit`).set(auth(tokenA)).send({ answers: [-1, -1, -1, -1] }).expect(200);
      expect(skipped.body.score).toBe(0);
      expect(skipped.body.results[0].explanation.length).toBeGreaterThan(0);
      expect(skipped.body.results[0].sourcePage).toBeGreaterThan(0);

      const perfect = await request(server()).post(`/api/quizzes/${quiz.id}/submit`).set(auth(tokenA))
        .send({ answers: skipped.body.results.map((r: any) => r.correctIndex) }).expect(200);
      expect(perfect.body.score).toBe(4);
      expect(perfect.body.percentage).toBe(100);

      const list = await request(server()).get(`/api/quizzes?documentId=${docId}`).set(auth(tokenA)).expect(200);
      expect(list.body[0]).toMatchObject({ id: quiz.id, questionCount: 4, attemptCount: 2, bestPercentage: 100 });
    });

    it('can focus a quiz on a topic', async () => {
      const r = await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenA)).send({ numQuestions: 3, topic: 'DNA genetics nucleotides' }).expect(201);
      expect(r.body.questions).toHaveLength(3);
    });
  });

  describe('dashboard', () => {
    it('summarizes my activity', async () => {
      const r = await request(server()).get('/api/dashboard').set(auth(tokenA)).expect(200);
      expect(r.body.stats).toMatchObject({ documents: 1, quizzes: 2, quizAttempts: 2 });
      expect(r.body.stats.conversations).toBeGreaterThanOrEqual(2);
      expect(r.body.stats.averageScore).toBe(50);
      expect(r.body.recentDocuments[0].fileName).toBe('biology.pdf');
      expect(r.body.recentConversations[0].documentName).toBe('biology.pdf');
    });
  });

  describe('authorization: users cannot touch each other\'s data', () => {
    it('hides documents, chat, summaries, quizzes and conversations behind 404', async () => {
      const conv = (await request(server()).get(`/api/documents/${docId}/conversations`).set(auth(tokenA))).body[0];
      const quizId = (await request(server()).get('/api/quizzes').set(auth(tokenA))).body[0].id;
      await request(server()).get(`/api/documents/${docId}`).set(auth(tokenB)).expect(404);
      await request(server()).delete(`/api/documents/${docId}`).set(auth(tokenB)).expect(404);
      await request(server()).post(`/api/documents/${docId}/chat`).set(auth(tokenB)).send({ question: 'What is photosynthesis?' }).expect(404);
      await request(server()).post(`/api/documents/${docId}/summary`).set(auth(tokenB)).send({}).expect(404);
      await request(server()).post(`/api/documents/${docId}/quizzes`).set(auth(tokenB)).send({}).expect(404);
      await request(server()).get(`/api/conversations/${conv.id}`).set(auth(tokenB)).expect(404);
      await request(server()).get(`/api/quizzes/${quizId}`).set(auth(tokenB)).expect(404);
      await request(server()).post(`/api/quizzes/${quizId}/submit`).set(auth(tokenB)).send({ answers: [0, 0, 0, 0] }).expect(404);
      const dash = await request(server()).get('/api/dashboard').set(auth(tokenB)).expect(200);
      expect(dash.body.stats).toMatchObject({ documents: 0, conversations: 0, quizzes: 0 });
    });
  });

  describe('health', () => {
    it('/health/live answers without touching the database', async () => {
      await request(server()).get('/api/health/live').expect(200).expect({ status: 'ok' });
    });
  });

  describe('restart recovery', () => {
    it('marks documents left in Processing by a restart as Failed', async () => {
      const [{ id: userId }] = await ds.query(`SELECT id FROM users WHERE email='alice@example.com'`);
      const [{ id }] = await ds.query(`INSERT INTO documents (user_id, file_name, status) VALUES ($1, 'stuck.pdf', 'Processing') RETURNING id`, [userId]);
      expect(await app.get(DocumentsService).recoverInterrupted()).toBe(1);
      const r = await request(server()).get(`/api/documents/${id}`).set(auth(tokenA)).expect(200);
      expect(r.body.status).toBe('Failed');
      expect(r.body.errorMessage).toMatch(/restart/i);
      await ds.query(`DELETE FROM documents WHERE id=$1`, [id]);
    });
  });

  describe('deletion', () => {
    it('deleting a document cascades to chunks, conversations and quizzes', async () => {
      await request(server()).delete(`/api/documents/${docId}`).set(auth(tokenA)).expect(204);
      await request(server()).get(`/api/documents/${docId}`).set(auth(tokenA)).expect(404);
      const n = async (t: string) => Number((await ds.query(`SELECT count(*)::int AS n FROM ${t}`))[0].n);
      expect(await n('document_chunks')).toBe(0);
      expect(await n('conversations')).toBe(0);
      expect(await n('messages')).toBe(0);
      expect(await n('quizzes')).toBe(0);
      expect(await n('quiz_questions')).toBe(0);
      expect(await n('quiz_attempts')).toBe(0);
    });
  });
});
