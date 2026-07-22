# Deep Research (P2/P3)

## Quick start with Docker

```bash
# 1. Configure secrets in .env
#    DEEPSEEK_API_KEY=sk-...
#    SEARXNG_SECRET=change-me-to-a-random-string

# 2. Start the full stack (Postgres, SearXNG, backend, frontend)
docker compose up --build
```

Services:

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| SearXNG | http://localhost:8081 |
| Adminer | http://localhost:8080 |

Log in with `FIRST_SUPERUSER` / `FIRST_SUPERUSER_PASSWORD` from `.env`, then open **Research** in the sidebar.

## Local development (without full Docker)

```bash
# SearXNG only
docker compose up searxng searxng-valkey -d

# Backend
cd backend && uv sync --package app && uv run fastapi dev app/main.py

# Frontend
cd frontend && npm install && npm run dev
```

## E2E tests

```bash
cd frontend
npx playwright test research.spec.ts
```

Research UI tests mock the WebSocket so they do not require a live DeepSeek API key.

## P4: Session persistence

Research sessions are stored in PostgreSQL (`researchsession` table), scoped by `owner_id`.

- `GET /api/v1/research/sessions` — list sessions (users see only their own; superusers see all)
- `GET /api/v1/research/sessions/{id}` — session detail with turns and citations
- `DELETE /api/v1/research/sessions/{id}` — delete session

The WebSocket handler saves each completed answer automatically.

## P5: DOCX export and feature toggles

### DOCX export

```bash
# Install export dependencies locally
cd backend && uv sync --package app --extra research-export
```

- `POST /api/v1/research/export/docx` with `{ "markdown": "...", "title": "optional" }`
- Frontend **Export DOCX** button on the Research page

### Memory / Skills (env overrides)

Set in `.env` (override `config/research_settings.yaml`):

```env
RESEARCH_MEMORY_ENABLED=true
RESEARCH_SKILLS_ENABLED=true
RESEARCH_SKILLS_DIR=./skills
```

Restart the backend after changing these flags. When enabled, badges appear on the Research page.

## Volumes

| Path / volume | Purpose |
|---------------|---------|
| `./cache` → `/app/cache` | Fetched page cache |
| `./sessions` → `/app/sessions` | Research session files |
| `research-cache` | Production Docker cache volume |
| `research-sessions` | Production Docker session volume |
| `searxng-data` | SearXNG cache |
| `searxng-valkey-data` | SearXNG rate-limit store |
