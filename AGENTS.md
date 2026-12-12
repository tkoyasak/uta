# uuu

Personal, single-user diary web app (TanStack Start + Solid 2 + ui-sdk + Cloudflare D1).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code.

- [overview](docs/agents/overview.md) — purpose, scope, what the first version leaves out
- [architecture](docs/agents/architecture.md) — code layout, styling, database, tooling, deploy: what the config files don't say
- [auth](docs/agents/auth.md) — Cloudflare Access, the only auth; keeping it the only entrance
- [content-model](docs/agents/content-model.md) — entries, dates, save rules
- [ui](docs/agents/ui.md) — routes, entry page, draft, calendar popup
- [glossary](docs/agents/glossary.md) — domain terms

## Rules

- Cloudflare CLI is `cf` (`pnpm exec cf`), not wrangler.
- Schema changes: edit `db/schema.ts`, then `pnpm db:generate`. Never hand-write, rename or reorder anything in `db/migrations/`: D1 records each migration by its path, so a renamed one is applied again.
- jj runs no Git hooks, so `.vite-hooks/pre-commit` does not fire. Push with `jj push`, an alias in the repo's jj config (not checked in) that runs Betterleaks over unpushed commits and `pnpm check` before `jj git push`.
