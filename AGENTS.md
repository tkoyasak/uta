# Uta

Personal, single-user diary web app (React + TanStack Router + a Cloudflare Worker with one Durable Object).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code.

- [overview](docs/agents/overview.md) — purpose, scope, what the first version leaves out
- [architecture](docs/agents/architecture.md) — code layout, serving, styling, tooling, deploy: what the config files don't say
- [auth](docs/agents/auth.md) — Cloudflare Access, the only auth; keeping it the only entrance
- [content-model](docs/agents/content-model.md) — entries, dates, save rules
- [ui](docs/agents/ui.md) — routes, entry page, calendar popup, palette
- [glossary](docs/agents/glossary.md) — domain terms

## Rules

- The app is being rebuilt in the stages of [docs/plan.md](docs/plan.md), towards [docs/requirements.md](docs/requirements.md). Correct these docs in the stage that makes a line wrong.
- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval.
- After changing `worker/diary.ts` or anything in `src/entities/entries/`, run `vpr test:worker` besides `vpr test`. After changing the editor or either of those, run `vpr test:browser`.
- `packages/tidy-markdown/pkg/` is generated and ignored. `vpr wasm` builds it, and `vpr dev`, `vpr build`, `vpr test`, `vpr check` and `vpr deploy` run it first; it needs the Rust toolchain that `rust-toolchain.toml` names and the wasm-bindgen-cli that `mise.toml` pins. The built-in `vp check` and `vp test` read `pkg/` without building it, so run `vpr wasm` before them on a fresh checkout or after changing the Rust code.
