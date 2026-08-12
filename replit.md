# PatternAI

PatternAI is an authenticated AI workspace that learns reusable structure, voice, depth, reasoning, and methodology from example documents, then creates original work on new topics.

## Run & Operate

- `pnpm --filter @workspace/patternai run dev` — run the Vite frontend.
- `pnpm --filter @workspace/api-server run dev` — build and run the Express API.
- `pnpm --filter @workspace/api-server run typecheck` — typecheck the API.
- `pnpm --filter @workspace/patternai run typecheck` — typecheck the frontend.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI.
- `pnpm --filter @workspace/db run push` — push development Drizzle schema changes.
- `GET /api/healthz` — API health check.

Required runtime services and environment:

- `DATABASE_URL` — PostgreSQL connection string.
- Managed Clerk keys: `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `VITE_CLERK_PUBLISHABLE_KEY`.
- Object Storage: `DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PRIVATE_OBJECT_DIR`, and `PUBLIC_OBJECT_SEARCH_PATHS`.
- `OPENAI_API_KEY` — server-only key used by the provider adapter; never expose it to the browser.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9.
- Frontend: React, Vite, Wouter, TanStack Query, Tailwind, Clerk React.
- API: Express 5, Clerk Express middleware, esbuild.
- Database: PostgreSQL + Drizzle ORM.
- Validation and contract: OpenAPI, Orval, Zod v4.
- Storage: Replit Object Storage for private document bytes.
- AI: OpenAI behind an application-level provider interface.

## Where things live

- `artifacts/patternai/src/App.tsx` — PatternAI landing page, authenticated workspace routes, learning/generation UI, and Clerk-branded auth pages.
- `artifacts/patternai/src/index.css` — application theme, typography, and visual tokens.
- `artifacts/patternai/public/logo.svg` — logo used by the app and Clerk auth UI.
- `artifacts/api-server/src/routes/patternai.ts` — authenticated dashboard, learning sessions, profile editing, generation, evaluation, and section refinement endpoints.
- `artifacts/api-server/src/routes/storage.ts` — authenticated upload URL and private object-serving endpoints.
- `artifacts/api-server/src/lib/aiProvider.ts` — provider abstraction and OpenAI-backed analysis, pattern extraction, generation, and evaluation.
- `artifacts/api-server/src/lib/documentParser.ts` — TXT/Markdown, DOCX, and PDF text extraction.
- `artifacts/api-server/src/middlewares/auth.ts` — Clerk session validation and just-in-time local user provisioning.
- `lib/api-spec/openapi.yaml` — source-of-truth API contract.
- `lib/api-client-react/src/generated/` — generated React Query hooks.
- `lib/api-zod/src/generated/` — generated request/response validation and types.
- `lib/db/src/schema/patternai.ts` — source-of-truth database tables and insert schemas.

## Architecture decisions

- Clerk owns browser authentication and session cookies; API routes derive identity from Clerk and bridge it to a local PostgreSQL user row.
- Uploaded document bytes live in private Object Storage. PostgreSQL stores object paths, metadata, parsed text, and processing state.
- The AI pipeline separates source examples from learned patterns: analysis and extraction see examples, generation receives only the new topic, instructions, and structured Pattern Profile.
- Generated work is evaluated for pattern match, topic compliance, originality, and completeness. Low-originality output is regenerated with an explicit fresh-reasoning constraint.
- The MVP uses a provider interface rather than embedding OpenAI calls throughout route handlers, leaving room for another model provider later.

## Product

Users can create learning sessions, upload PDF/DOCX/TXT/Markdown examples, analyze them into editable Pattern Profiles, save profiles for reuse, generate original documents, review quality scores, edit content, apply section-level actions, copy content, and export plain text.

## User preferences

- Preserve the distinction between source content and reusable method.
- Keep generated work original; do not copy source phrases, claims, or examples.
- Keep auth and API keys server-safe.

## Gotchas

- The API workflow must be restarted after server or dependency changes because it bundles with esbuild before starting.
- `pdftotext` is used for PDF extraction because `pdf-parse` v2 loads browser canvas globals during Node startup.
- The frontend Vite config expects Replit to inject `PORT` and `BASE_PATH`; standalone builds must provide those values.
- Browser API requests use Clerk cookies. Do not add bearer-token handling to the web client.
- Regenerate Orval output after changing `lib/api-spec/openapi.yaml`, then refresh the DB declaration output before API typechecking if schema exports change.

## Pointers

- See `.local/skills/react-vite/SKILL.md` for React/Vite conventions.
- See `.local/skills/clerk-auth/SKILL.md` for managed Clerk setup and routing requirements.
- See `.local/skills/object-storage/SKILL.md` for private file storage conventions.
- See `.local/skills/pnpm-workspace/references/openapi.md` and `references/db.md` for contract and database workflow.