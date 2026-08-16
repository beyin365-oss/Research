# Deployment

PatternAI can run as a single Node web service on Render, Railway, Fly.io, or another host that provides a `PORT` environment variable.

## Generic Node host

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

The root scripts build the Vite frontend and API bundle, then start the API. The API serves `artifacts/patternai/dist/public` and the SPA fallback from the same origin, so `/api/*` and the browser application work together without a frontend proxy.

Required environment variables for MongoDB:

- `DATABASE_PROVIDER=mongodb`
- `MONGODB_URI` (your MongoDB Atlas connection string)
- `MONGODB_DB_NAME` (defaults to `patternai`)
- `CLERK_SECRET_KEY`
- `CLERK_PUBLISHABLE_KEY`
- `VITE_CLERK_PUBLISHABLE_KEY` (available during the frontend build)
- `OPENAI_API_KEY`
- `DEFAULT_OBJECT_STORAGE_BUCKET_ID`
- `PRIVATE_OBJECT_DIR`
- `PUBLIC_OBJECT_SEARCH_PATHS`

### Switching to PostgreSQL

The API uses a provider/repository boundary, so the application routes do not
depend on MongoDB or PostgreSQL query syntax. To use the existing PostgreSQL
implementation instead, set:

```text
DATABASE_PROVIDER=postgres
DATABASE_URL=postgresql://...
```

The PostgreSQL schema can still be applied with the existing Drizzle command.
Switching providers does not automatically migrate existing records; export
and transform data before changing a production deployment.

## Render

The included `render.yaml` uses:

- Build: `pnpm install --frozen-lockfile && pnpm run build`
- Start: `pnpm start`
- Health check: `/api/healthz`

Set the repository root as Render's Root Directory. Do not use the Replit-only filtered command `pnpm --filter @workspace/patternai run dev`; that command starts the Vite development server and is not the production entrypoint.

For MongoDB Atlas, create a database user, allow the Render service's outbound
network access according to your Atlas network rules, and put the Atlas URI in
Render as the secret value for `MONGODB_URI`. Do not commit the URI.

## Other platforms

- **Railway:** use the same build and start commands; expose the generated public service port.
- **Fly.io:** use the same commands in a Node 24 image and set the service port to the platform `PORT`.
- **Static hosting:** only suitable for the landing page. The authenticated workspace still needs the API service and a same-origin/reverse-proxy path for `/api`.

The current private file-storage implementation uses Replit Object Storage credentials. On non-Replit hosts, configure an equivalent object-storage adapter or replace `ObjectStorageService` with the host's S3/GCS provider before relying on document uploads in production.