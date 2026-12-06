# StudyMate AI

**Your personal AI-powered learning companion.** Upload a PDF (lecture notes, a textbook chapter, a paper) and StudyMate answers questions from it, summarizes it, and quizzes you on it. Every answer cites the pages it came from, and if the document doesn't contain the answer, StudyMate says so instead of guessing.

Built for the *Build Your First AI App 2026* hackathon (Document Q&A / AI Study Assistants).

## What makes it different

Generic chatbots answer from general knowledge. StudyMate is built around *grounding*:

- **Cited answers.** Inline page tabs (`p. 4`) link to the exact passages in a "Sources" margin.
- **Honest refusals.** If retrieval finds nothing relevant, the LLM is **not called at all**; the app replies that the document doesn't cover it. If the model itself judges the excerpts insufficient, it must reply `NOT_IN_DOCUMENT`, which the app turns into the same refusal.
- **Quizzes tied to the source.** Each question stores the page its answer comes from, so a wrong answer sends you straight to the passage to re-read.

## Features

| Area | What it does |
|---|---|
| Auth | Register, login, JWT, bcrypt-hashed passwords, per-user data isolation |
| Documents | PDF upload (type + signature + size validated), per-page text extraction, upload / list / delete |
| Ask | RAG chat with follow-up memory, page citations, conversation history |
| Summary | Brief / standard / detailed, optionally limited to a page range |
| Quiz | Multiple-choice, 3 difficulty levels, optional topic focus, grading, explanations, source pages, retakes |
| Dashboard | Totals, average score, recent documents, conversations and quizzes |

## Architecture

```
React + TypeScript + Tailwind  ──HTTPS/JSON──▶  NestJS API  ──SQL──▶  PostgreSQL + pgvector
        (Vite)                                    │
                                                  └──HTTPS──▶  Google Gemini API
                                                              (embeddings + generation)
```

### RAG pipeline

```
Upload PDF ─▶ extract text per page (pdf.js) ─▶ clean ─▶ chunk (~1200 chars, 150 overlap, never across pages)
          ─▶ embed chunks (Gemini embedding, 768-d, RETRIEVAL_DOCUMENT) ─▶ store in PostgreSQL (pgvector)

Question ─▶ embed (RETRIEVAL_QUERY) ─▶ cosine search inside THIS document only (top 5)
         ─▶ drop chunks beyond RETRIEVAL_MAX_DISTANCE ─▶ none left? refuse (no LLM call)
         ─▶ prompt = rules + recent conversation + excerpts ─▶ Gemini ─▶ answer + sources
```

Why these choices: one PostgreSQL database holds users, text *and* vectors (no separate vector service to host); chunks carry their page number so citations are exact; the AI provider sits behind a small `AiProvider` interface, so swapping Gemini for another model is one class.

### Backend layout

```
backend/src
  ai/          AiProvider interface, Gemini client (retry/backoff), offline mock for tests
  auth/        register, login, JWT strategy and guard
  documents/   upload, pdf.js extraction, chunker, pgvector retrieval, summaries
  chat/        grounded Q&A and conversation history
  quiz/        generation, JSON validation, shuffling, grading
  dashboard/   aggregate stats
  entities/    TypeORM entities (users, documents, document_chunks, conversations, messages, quizzes, quiz_questions, quiz_attempts)
frontend/src
  pages/       Auth, Dashboard, Library, Workspace
  components/  AskTab, SummaryTab, QuizTab, layout and UI helpers
  lib/         API client, auth context, safe rich-text renderer
```

## Run it locally

Requirements: **Node.js 20+** (22 recommended), **PostgreSQL with the pgvector extension**, and a free [Gemini API key](https://aistudio.google.com/apikey).

### 1. Database

Easiest (Docker):

```bash
docker compose up -d db        # PostgreSQL 17 + pgvector on localhost:5433
```

No Docker? Create a free [Neon](https://neon.tech) or [Supabase](https://supabase.com) project (both include pgvector) and use its connection string. A plain local PostgreSQL install usually does **not** include pgvector.

### 2. Backend

```bash
cd backend
cp .env.example .env           # Windows: copy .env.example .env
# edit .env: DATABASE_URL, JWT_SECRET (long random string), GEMINI_API_KEY
npm install
npm run start:dev              # http://localhost:3000/api   (Swagger: /api/docs)
```

With the Docker database use `DATABASE_URL=postgres://postgres:devpass@localhost:5433/studymate`. Tables and the `vector` extension are created automatically on first start.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                    # http://localhost:5173  (proxies /api to the backend)
```

## Configuration (backend `.env`)

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | required |
| `JWT_SECRET` | Token signing secret (16+ chars) | required |
| `GEMINI_API_KEY` | Google AI Studio key | required for AI features |
| `GEMINI_MODEL` | Generation model. The default `gemini-flash-latest` is an alias Google keeps pointed at its current Flash model | `gemini-flash-latest` |
| `GEMINI_FALLBACK_MODEL` | Used automatically if the main model is overloaded (503) or retired (404); generation only | `gemini-flash-lite-latest` |
| `GEMINI_EMBEDDING_MODEL` | Embedding model | `gemini-embedding-001` |
| `RETRIEVAL_MAX_DISTANCE` | Max cosine distance for a chunk to count as relevant | `0.55` |
| `RETRIEVAL_TOP_K` | Chunks sent to the model | `5` |
| `MAX_UPLOAD_MB`, `MAX_PDF_PAGES` | Upload limits (protect your free quota) | `15`, `150` |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated | `http://localhost:5173` |
| `DATABASE_SSL` | `true` for most hosted databases | `false` |
| `DB_SYNC` | Auto-create tables from entities | `true` |

**Check these before demoing:** Google retires model names and changes free-tier limits over time (Gemini 2.5 Flash, for example, was retired in December 2026). Run `npm run check:ai` in `backend/`: it tests your key, lists the models available to it, and confirms both the generation and embedding models respond. Check quotas in [AI Studio](https://aistudio.google.com). If answers are wrongly refused (or irrelevant text is accepted), tune `RETRIEVAL_MAX_DISTANCE`: raise it to be more permissive, lower it to be stricter.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Vite prints `http proxy error ... ECONNREFUSED` | The backend is not running. In a separate terminal: `cd backend && npm run start:dev`, and read its output. It must end with `API ready on http://localhost:3000/api`. If it exits instead, the message above it says why (usually `DATABASE_URL`, a missing `.env`, or no pgvector extension). |
| Backend: `Could not enable the pgvector extension` | Your PostgreSQL has no pgvector. Use `docker compose up -d db` (port 5433) or a Neon/Supabase database. |
| "The AI model ... is not available" | Google retired that model name. Set `GEMINI_MODEL=gemini-flash-latest`, restart the API, run `npm run check:ai`. |
| Log shows `Gemini 503 ... high demand` | Temporary overload on Google's side (common on the free tier). The API retries for about 25 seconds, then switches to `GEMINI_FALLBACK_MODEL`. If a request still fails, wait a few seconds and repeat it. A *document upload* that fails this way is marked `Failed`: delete it and upload again. |
| Document status `Failed` right after upload | Open the document row: the message says why (scanned PDF, quota, or the embedding model name). Fix, then upload again. |
| Answers always "not found" | `RETRIEVAL_MAX_DISTANCE` is too strict for your embeddings. Raise it (try `0.65`). |
| Answers cite unrelated pages | Lower `RETRIEVAL_MAX_DISTANCE` (try `0.45`). |
| Port 3000 already in use | Set `PORT` in `.env` and `VITE_PROXY_TARGET=http://127.0.0.1:<port>` when starting Vite. |

## API

Interactive docs at `/api/docs`. All routes except register/login require `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Create account, sign in |
| GET | `/api/auth/me` | Current user |
| POST | `/api/documents` | Upload a PDF (`multipart`, field `file`); processed in the background |
| GET | `/api/documents`, `/api/documents/:id` | List / read (poll `status`: Processing, Ready, Failed) |
| DELETE | `/api/documents/:id` | Delete with all chunks, chats and quizzes |
| POST | `/api/documents/:id/chat` | `{question, conversationId?}` → answer, sources, `grounded` |
| GET | `/api/documents/:id/conversations`, `/api/conversations/:id` | History |
| POST | `/api/documents/:id/summary` | `{level, pageFrom?, pageTo?}` |
| POST | `/api/documents/:id/quizzes` | `{numQuestions, difficulty, topic?}` (answers are hidden until submit) |
| POST | `/api/quizzes/:id/submit` | `{answers: number[]}` → score, explanations, source pages |
| GET | `/api/quizzes?documentId=` , `/api/quizzes/:id` | List / read |
| GET | `/api/dashboard` | Stats and recent activity |

## Tests

```bash
cd backend
npm test            # 34 unit tests: chunker, quiz parser, follow-up detection, Gemini client (mocked HTTP)
npm run test:e2e    # 23 end-to-end tests on a real PostgreSQL + pgvector database
```

The e2e suite needs a database it may wipe: `DATABASE_URL=postgres://postgres:devpass@localhost:5433/studymate_test npm run test:e2e` (create the `studymate_test` database first). It uses `AI_PROVIDER=mock`, an **offline test double that is not an AI model** (hashed word vectors, templated text). It exists so the full pipeline (real PDFs, chunking, pgvector search, citations, refusals, grading, authorization, cascading deletes) can be verified without an API key. The Gemini client is tested separately with mocked HTTP. The mock is never used unless you set `AI_PROVIDER=mock`.

## Security

Passwords are bcrypt-hashed; JWT auth on every private route; every query is scoped to the signed-in user (other users' resources return 404); DTO validation rejects unknown fields; PDFs are checked by file signature; upload size and page limits; rate limits (stricter on AI endpoints and login); the API key is read from the environment and sent in a header, never logged or placed in URLs; model output is rendered as React elements, never as HTML; document text is treated as untrusted in prompts.

## Deployment

- **Database:** Neon or Supabase (pgvector included). Set `DATABASE_SSL=true`.
- **API:** any Docker host (Render, Railway, Fly.io). `backend/Dockerfile` is included. Set `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `CORS_ORIGIN` (your frontend URL), `DATABASE_SSL=true`.
- **Frontend:** Vercel or Netlify. Build command `npm run build`, output `dist`, env `VITE_API_URL=https://<your-api>/api`. Add an SPA fallback so all routes serve `index.html` (Netlify: `/* /index.html 200` in `public/_redirects`; Vercel: a rewrite to `/index.html`).

Free tiers have limits (sleeping services, request quotas); check each provider's current terms.

## Known limitations

- **Text PDFs only.** Scanned documents (images of text) have no extractable text and are rejected with a clear message. OCR is not implemented.
- **AI answers can be wrong.** Grounding and citations reduce this but do not eliminate it; verify important facts against the cited pages. Quiz questions are model-written and may occasionally be flawed.
- **Free-tier quotas.** Gemini limits apply per project. Large uploads use many embedding calls, which is why page and chunk limits exist. Quota errors are surfaced as a clear message.
- **Very long documents** are sampled evenly for summaries and untargeted quizzes (flagged in the UI); chat retrieval always searches the whole document.
- `DB_SYNC=true` creates tables automatically, which is convenient here; a production system should use migrations. Original PDFs are not stored, only their extracted text.
- The Gemini integration could not be exercised against the live API during development (no network access to it from the build environment). It is covered by mocked-HTTP tests of the request/response contract; run one real upload and question with your key before the demo.

## AI-assisted development and personal contribution

*(Fill this in before submitting; the hackathon asks for it.)*

- **AI tools used:** Claude (Anthropic) assisted with architecture, scaffolding, and test writing.
- **My contribution:** *describe what you designed, decided, changed, debugged, and learned. For example: choice of NestJS + pgvector, tuning the retrieval threshold on your own PDFs, testing with real course material, UX decisions.*
# StudyMate-AI
