# Uta

Personal, single-user diary web app (Void + Solid 2 + TanStack Router + ui-sdk + Cloudflare D1).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code.

- [overview](docs/agents/overview.md) — purpose, scope, what the first version leaves out
- [architecture](docs/agents/architecture.md) — code layout, styling, database, tooling, deploy: what the config files don't say
- [auth](docs/agents/auth.md) — Cloudflare Access, the only auth; keeping it the only entrance
- [content-model](docs/agents/content-model.md) — entries, dates, save rules
- [ui](docs/agents/ui.md) — routes, entry page, draft, calendar popup
- [glossary](docs/agents/glossary.md) — domain terms

## Rules

- Void builds, serves and deploys the app (`vpx void`); read `node_modules/void/docs/` before using a Void API. Don't run `wrangler` or `cf`: Void writes the Cloudflare config from `void.config.ts`.
- Put every Void route under `routes/api/`. Don't add `middleware/`, `pages/`, a route outside `/api`, Void edge rules or `void/live`: any of them makes every page request run the Worker. `tests/asset-routing.test.ts` checks for each of them.
- Schema changes: edit `db/schema.ts`, then `vpr db:generate` and `vpr db:migrate`. Never rename, reorder or edit a migration in `db/migrations/`: Void records each applied migration by its file name in `_void_migrations`, so a renamed one is applied again.
- After changing `src/features/editor/autosave.ts`, run `vpx oracle-gaps --package . --source src/features/editor/autosave.ts` and account for every gap it reports: `vp test run` stays green on mutants that no law catches.
- `packages/tidy-markdown/tidy_markdown*` files are generated and ignored. `vpr wasm` builds them, and `vpr dev`, `vpr build`, `vpr test`, `vpr check` and `vpr deploy` run it first; it needs the Rust toolchain that `rust-toolchain.toml` names and the wasm-bindgen-cli that `mise.toml` pins. The built-in `vp check` and `vp test` read those files without building them, so run `vpr wasm` before them on a fresh checkout or after changing the Rust code.
