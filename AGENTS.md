# Uta

A diary web app for one user, its owner: TanStack Start for Solid 2 in SPA mode, CodeMirror, and a Cloudflare Worker with one D1 table.

- Before you change what the app does, or give up one quality for another, read the [requirements](docs/requirements.md). The first one wins over all others: text the user typed is not lost.
- Before you deploy, or touch Cloudflare Access or the database, read [deploy](docs/deploy.md).

## How text is saved

`src/writing/state.ts` is the model, and `src/diary/diary.server.ts` decides on the server. The code and the issues use these words:

- **Draft**: text that the server has not confirmed, in `localStorage`. There is one for each date, not one for each tab. Every change is written there first, and sent once the typing pauses.
- **Version**: the id of one save, made by the device. A save also names every version its text builds on, in `replaces`. The server stores it if the date was never saved, or if the version it holds is one of them or the save's own, so a save without an answer is sent again under the same version.
- **Refusal**: the server's answer to a save that it does not store, with the text it holds. It is a **conflict**, and the user chooses, if that text is news to the device. The exception is a text that builds on this save when nothing was typed since: the device takes it over without asking.
- **Leftover**: a draft of a date that no tab has open. It is sent in the background.
- **Conversion**: Japanese typed with an input method and not yet confirmed. Until it ends, nothing else may change the text in the editor.

## Checks

- After a change, run `vpr check`, and `vpr test` too unless only docs changed.
- If the change reaches the page or a server function, also run `vpr test:browser`, which builds first and drives an installed Google Chrome.
- After changing `src/writing/` or `src/diary/diary.server.ts`, run the property test for longer, about 80 seconds: `UTA_RUNS=2000 vp test run --project unit saving.property`. Keep its whole output: the steps are random, and only the printed seed brings a failure back.
- No test runs in Safari, which the layout is made for. After a change to the editor or the header, ask the owner to go through the list in [deploy](docs/deploy.md#on-the-devices).

## Rules

- The repository is public. Never commit a copy of the diary. `.cloudflare/state/` in the owner's checkout can hold one, so leave it in place.
- Deploying and any `cf` command that writes to the Cloudflare account need the owner's approval.
- `cloudflare.config.ts` is the only Cloudflare config, and `cf` is the CLI for it. Don't add a Wrangler config.
- Before you use an API of Solid, TanStack or ui-sdk, read the skill of its package. `vp install` links the skills to `.claude/skills`. These versions differ from the ones most examples are written for.
- TanStack Start is a release candidate. After an upgrade, check whether each workaround is still needed: take it out and run the tests. Each has its reason in a comment. Most name TanStack or the release candidate, but not all: look also in `src/routes/`, `src/diary/diary.functions.ts` and `vitest.config.ts`.
