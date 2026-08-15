---
name: Render pnpm setup
description: Render's build filesystem may prevent Corepack from replacing its system pnpm binary.
---

Render already provides pnpm in its Node build environment, and `corepack enable` can fail with `EROFS` when it tries to modify `/usr/bin`. Use the preinstalled `pnpm` directly in Render build commands.

**Why:** Render's system directories are read-only during builds.

**How to apply:** Prefer `pnpm install --frozen-lockfile && pnpm run build`; do not prepend `corepack enable` in Render commands.