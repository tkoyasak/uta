# Uta

Personal, single-user diary web app (TanStack Start for Solid 2 in SPA mode + CodeMirror + a Cloudflare Worker with one D1 table).

Code says how, tests say what, commit messages say why, comments say why not.

- Name each test after the behaviour it pins down.
- Comment only where a reader would reach for an alternative you rejected, and say why you rejected it.
- Docs hold only what the repository cannot show: [requirements](docs/requirements.md) and [deploy](docs/deploy.md).

## Rules

- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval.
- After a change, run `vpr check`, and `vpr test` too unless only docs changed. If the change reaches the page or the API, also run `vpr test:browser`, which builds first and drives an installed Google Chrome.
- After changing `src/writing/` or `src/diary/diary.server.ts`, run the property test for longer, about 80 seconds: `UTA_RUNS=2000 vp test run --project unit saving.property`.
- Before you use an API of Solid or TanStack, read the skill of its package. `vp install` links the skills to `.claude/skills`. Both packages differ from the versions most examples are written for.
- TanStack Start is a release candidate. After an upgrade, check whether each workaround is still needed: take it out and run the tests. A comment that names TanStack or the release candidate marks each one.
- No test runs in Safari, which the layout is made for. After a change to the editor or the header, ask the owner to go through the list in [deploy](docs/deploy.md#on-the-devices).
- The repository is public. Never commit a copy of the diary.
