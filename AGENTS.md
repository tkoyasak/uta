# Uta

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

- Cloudflare CLI is `cf` (`vpx cf`), not wrangler.
- Schema changes: edit `db/schema.sql`, then `vpr db:new <name>` and `vpr db:dev`. Never rename, reorder or edit a migration that `db/reylo.lock` lists: D1 records each migration by its file name, so a renamed one is applied again.
- Queries are `.sql` files imported through Reylo; read https://reylo.dev/docs/sqlite before writing one.
- After changing any `.sql` file, run `vpr db:analyze`: `vp check` reports nothing for a broken query, and jj commits skip the pre-commit hook that would.
- After changing `src/features/editor/autosave.ts`, run `vpx oracle-gaps --package . --source src/features/editor/autosave.ts` and account for every gap it reports: `vp test run` stays green on mutants that no law catches.
- `packages/tidy-markdown/tidy_markdown*` files are generated and ignored. `vpr wasm` builds them, and `vpr dev`, `vpr build`, `vpr test`, `vpr check` and `vpr deploy` run it first; it needs the Rust toolchain that `rust-toolchain.toml` names and the wasm-bindgen-cli that `mise.toml` pins. The built-in `vp check` and `vp test` read those files without building them, so run `vpr wasm` before them on a fresh checkout or after changing the Rust code.
