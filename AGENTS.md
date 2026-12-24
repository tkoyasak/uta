# Uta

Personal, single-user diary web app (React + TanStack Router + a Cloudflare Worker with one Durable Object).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code.

- [overview](docs/agents/overview.md) — purpose and user
- [architecture](docs/agents/architecture.md) — code layout, serving, styling, tooling, deploy: what the config files don't say
- [decisions](docs/agents/decisions.md) — why it is built this way, what was rejected, known limits
- [auth](docs/agents/auth.md) — Cloudflare Access, the only auth; keeping it the only entrance
- [content-model](docs/agents/content-model.md) — entries, dates, save rules, history
- [ui](docs/agents/ui.md) — routes, entry page, calendar popup, palette
- [glossary](docs/agents/glossary.md) — domain terms

[docs/requirements.md](docs/requirements.md) says what the app must do, and [docs/plan.md](docs/plan.md) how it will be rebuilt for that. The docs above describe the app before the rebuild. Their codes, such as K2, point to the earlier requirements, which docs/requirements.md links to.

## Rules

- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval.
- After changing `worker/diary.ts` or anything in `shared/` or `src/entries/`, run `vpr test:worker` besides `vpr test`. After changing the editor or any of those, run `vpr test:browser`.
- `packages/tidy-markdown/pkg/` is generated and ignored. `vpr wasm` builds it, and `vpr dev`, `vpr build`, `vpr test`, `vpr check` and `vpr deploy` run it first; it needs the Rust toolchain that `rust-toolchain.toml` names and the wasm-bindgen-cli that `mise.toml` pins. The built-in `vp check` and `vp test` read `pkg/` without building it, so run `vpr wasm` before them on a fresh checkout or after changing the Rust code.
