# Uta

Uta is a diary web app for one user, its owner. Text that the user typed must not be lost. That comes before every other quality.

The [requirements](docs/requirements.md) rank the other qualities and list what the owner accepts. Read them before you change what the app does, or give up one quality for another.

## What several files rely on

- **Saving.** Every change goes into `localStorage` first, and to the server once the typing pauses. Whether a text is saved, may replace another one or is in conflict with it depends on one question: which changes it takes into account. Before you change any of this, read `src/saving/text.ts`, `src/saving/writing.ts` and `save` in `src/saving/text.server.ts`, in this order.
- **Deploys.** Open tabs and stored drafts outlive a deploy. Each answer of the server names its build. A tab of another build does not read the answer, and loads itself again once the user pauses. Until then it sends what it always sent, and the server must either refuse that or take it in the old sense. If you change the shape of a draft or of a version, go on reading the old one.
- **Conversion.** Japanese typed with an input method is in conversion until the user confirms it. Until then, nothing else may change the text in the editor, and the page must not reload itself. Safari can end a conversion without `compositionend`.
- **Where code runs.** The end of a file name says it, as TanStack Start expects. The page calls the functions in `*.functions.ts`, and the Worker runs them. `*.server.ts` is only for the Worker, and `*.client.tsx` only for the browser. A build fails if one of these two gets into the code of the other side. `vpr check` does not notice it. Put each file into the folder of its feature. What any folder may use goes into `src/lib/`, under a name that says what it holds, like `date.ts`.

The code, the tests and the issues use each of these words for one thing only. Do the same, and add no synonyms.

- **Version**: which changes a text takes into account, in its body or given up for it. It holds the number of the last one of each writer.
- **Writer**: one opening of a date in one tab.
- **Draft**: a text that the server has not confirmed, in `localStorage`. All tabs share the drafts, and a date can have several.
- **Conflict**: neither of two texts of a date takes all changes of the other one into account, and the user has to choose.
- **Outdated**: said of a page that has to be loaded again, after a deploy or the end of a login.

## Checks

Run the checks yourself. There is no CI, and the hook before a push runs `vp check` and a scan for secrets, but no tests. `jj git push` runs that hook only through [juke](https://github.com/tkoyasak/juke). Without it, jj skips the hook without a word. In a new checkout or worktree, run `mise install` and `vp install` first.

- After every change, run `vpr check`. Unless you changed only docs, run `vpr test` too.
- After a change that reaches the page or a server function, run `vpr test:browser`. It needs Google Chrome.
- After a change in `src/saving/`, run the property test for longer, which takes over a minute: `UTA_RUNS=2000 vp test run --project unit saving.property`. Keep its whole output. The steps are random, and only the printed seed brings a failure back.
- After a change to the editor or the header, ask the owner to go through the [list for Safari](docs/deploy.md#on-the-devices). The layout is made for Safari, and no test runs there.

## Diary and Cloudflare

- The repository, its issues and its pull requests are public. Keep the text of the diary out of them.
- Leave `.cloudflare/state/` in place. In the owner's checkout it can hold a copy of the diary.
- Ask the owner before you deploy or run a `cf` command that writes to the Cloudflare account. Read [deploy](docs/deploy.md) before that, and before you touch Cloudflare Access or the database.
- Configure Cloudflare in `cloudflare.config.ts` and use `cf`, the CLI for it. Don't add a Wrangler config.

## Libraries

- Before you use an API of Solid, TanStack or ui-sdk, read the skill of its package in `.claude/skills`. `vp install` links them there. Most examples elsewhere are written for other versions.
- TanStack Start is a release candidate. After you upgrade it, take out each workaround and run the tests to see whether it is still needed. The reasons are in comments in `*.config.ts`, `src/calls/transport.ts` and the files that import from `@tanstack`.
