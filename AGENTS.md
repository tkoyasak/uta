# Uta

Personal, single-user diary web app (Solid 2 + CodeMirror + a Cloudflare Worker with one D1 table).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code.

- [architecture](docs/agents/architecture.md) — layout, import rules, serving, local database, tests: what the config files don't say
- [saving](docs/agents/saving.md) — the rules that keep text safe; before touching `src/entries/`, `src/session.ts` or `worker/entries.ts`
- [ui](docs/agents/ui.md) — editor, messages, conflict, calendar, palette, iPhone, reload after a deploy
- [auth](docs/agents/auth.md) — Cloudflare Access, the only login; before touching the config, the API's checks or headers
- [decisions](docs/agents/decisions.md) — why it is built this way, what was rejected, measurements, known limits; before replacing a library or tool
- [glossary](docs/agents/glossary.md) — domain terms

[docs/requirements.md](docs/requirements.md) says what the app must do. Codes such as S2 point there. [docs/deploy.md](docs/deploy.md) has the steps to deploy, roll back, and copy or restore the diary. The first deploy of this app has not happened yet, and it needs those steps.

## Rules

- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval. The old Durable Object with its diary is deleted only after the owner confirms it again.
- After a change, run `vpr check`, and `vpr test` too unless only docs changed. If the change reaches the page or the API, also run `vpr test:browser`, which does the `vpr build` first. After changing `src/entries/` or `worker/entries.ts`, run the property test for longer, as [saving](docs/agents/saving.md#what-the-property-test-covers) says.
- `packages/tidy-markdown/pkg/` is generated and ignored. `vpr wasm` builds it, and `vpr dev`, `vpr build`, `vpr test`, `vpr check` and `vpr deploy` run it first; it needs the Rust toolchain that `rust-toolchain.toml` names and the wasm-bindgen-cli that `mise.toml` pins. The built-in `vp check` and `vp test` read `pkg/` without building it, so run `vpr wasm` before them on a fresh checkout or after changing the Rust code.
