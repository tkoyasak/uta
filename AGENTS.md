# Uta

Personal, single-user diary web app (Solid 2 + CodeMirror + a Cloudflare Worker with one D1 table).

## Project docs

Read the relevant doc in `docs/agents/` before touching the code. The docs describe the code, they don't bind it: if another way is better, change both. What must hold is in [requirements](docs/requirements.md), [saving](docs/agents/saving.md), [auth](docs/agents/auth.md) and the rules below. Why something was built as it is stands in the commits and pull requests, so don't write it here.

- [architecture](docs/agents/architecture.md) — layout, import rules, serving, local database, tests: what the config files don't say
- [saving](docs/agents/saving.md) — the rules that keep text safe; before touching `src/web/entries/`, `src/web/session/` or `src/api/entries.ts`
- [ui](docs/agents/ui.md) — editor, messages, conflict, calendar, palette, iPhone, reload after a deploy
- [auth](docs/agents/auth.md) — Cloudflare Access, the only login; before touching the config, the API's checks or headers
- [glossary](docs/agents/glossary.md) — domain terms

[docs/requirements.md](docs/requirements.md) says what the app must do. Codes such as S2 point there. [docs/deploy.md](docs/deploy.md) has the steps to deploy, roll back, and copy or restore the diary.

## Rules

- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval.
- After a change, run `vpr check`, and `vpr test` too unless only docs changed. If the change reaches the page or the API, also run `vpr test:browser`, which does the `vpr build` first. After changing `src/web/entries/` or `src/api/entries.ts`, run the property test for longer, as [saving](docs/agents/saving.md#what-the-property-test-covers) says.
