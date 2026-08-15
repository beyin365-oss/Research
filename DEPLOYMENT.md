# Deployment

PatternAI can run as a single Node web service on Render, Railway, Fly.io, or another host that provides a `PORT` environment variable.

## Generic Node host

From the repository root:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

The root scripts build the Vite frontend and API bundle, then start the API. The API serves `artifacts/patternai/dist/public` and the SPA fallback from the same origin, so `/api/*` and the browser application work together without a frontend proxy.

Required environment variables:

- `DATABASE_URL`
- `CLERK_SECRET_KEY`
- `CLERK_PUBLISHABLE_KEY`
- `VITE_CLERK_PUBLISHABLE_KEY` (available during the frontend build)
- `OPENAI_API_KEY`
- `DEFAULT_OBJECT_STORAGE_BUCKET_ID`
- `PRIVATE_OBJECT_DIR`
- `PUBLIC_OBJECT_SEARCH_PATHS`

## Render

The included `render.yaml` uses:

- Build: `corepack enable && pnpm install --frozen-lockfile && pnpm run build`
- Start: `pnpm start`
- Health check: `/api/healthz`

Set the repository root as Render's Root Directory. Do not use the Replit-only filtered command `pnpm --filter @workspace/patternai run dev`; that command starts the Vite development server and is not the production entrypoint.

## Other platforms

- **Railway:** use the same build and start commands; expose the generated public service port.
- **Fly.io:** use the same commands in a Node 24 image and set the service port to the platform `PORT`.
- **Static hosting:** only suitable for the landing page. The authenticated workspace still needs the API service and a same-origin/reverse-proxy path for `/api`.

The current private file-storage implementation uses Replit Object Storage credentials. On non-Replit hosts, configure an equivalent object-storage adapter or replace `ObjectStorageService` with the host's S3/GCS provider before relying on document uploads in production.