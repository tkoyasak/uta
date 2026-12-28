# Uta

Personal, single-user diary web app (Solid 2 + CodeMirror + a Cloudflare Worker with one D1 table).

Code says how, tests say what, commit messages say why, comments say why not.

- Name each test after the behaviour it pins down.
- Comment only where a reader would reach for an alternative you rejected, and say why you rejected it.
- Docs hold only what the repository cannot show: [requirements](docs/requirements.md) and [deploy](docs/deploy.md).

## Rules

- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config. Deploying and any `cf` command that writes to the account need the owner's approval.
- After a change, run `vpr check`, and `vpr test` too unless only docs changed. If the change reaches the page or the API, also run `vpr test:browser`, which builds first and drives an installed Google Chrome.
- After changing `src/web/entries/` or `src/api/entries.ts`, run the property test for longer, about 3 minutes: `UTA_RUNS=2000 vp test run --project unit saving.property`.
- No test runs in Safari, which the layout is made for. After a change to the editor or the header, ask the owner to go through the list in [deploy](docs/deploy.md#on-the-devices).
- The repository is public. Never commit a copy of the diary.
