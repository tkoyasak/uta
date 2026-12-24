# Plan for the redesign

This plan builds the app that [requirements.md](requirements.md) describes. The
codes in brackets, such as S1, point to it. U1–U3, K3 and P2 need no work. Delete this page when the last stage is
done.

The new app replaces the current one on `main`. The old app was never deployed, so
there is no diary to move and no old version to support. Entries in a local
development database are not carried over.

## Order

Saving comes first because lost text is the worst failure. The first deploy comes
right after it, because Safari, the Japanese keyboard and Cloudflare Access can only
be tested there. Everything else is built on what that deploy shows.

Every stage ends with `vpr check`, `vpr test` and `vpr build` passing, besides the
checks listed for it.

### 1. New base

- Replace Void, D1, Drizzle and Solid with `cloudflare.config.ts`, one Worker, an
  empty `Diary` Durable Object and a React page that shows today's date.
- Keep `src/libraries/date.ts`, `src/features/editor/format.ts`,
  `packages/tidy-markdown`, the styles, the ArkType setup and the layer lint rule.
- Rewrite `tests/entrance.test.ts` for the new config. Delete
  `tests/asset-routing.test.ts`: the config now states which requests run the
  Worker, so the entrance test checks that line too.
- Remove the web app manifest. Installing on the home screen is out of scope.
- Correct `AGENTS.md` and `docs/agents/*` in the stage that makes a line wrong, not at
  the end, because agents follow them. This stage removes the rules about Void, D1
  and `cf`.

Checks: opening a page does not run the Worker, and an unknown `/api` path answers 404.

### 2. Saving

- The Durable Object: the tables, the merge, the history, and refusing later dates
  [S1–S6, K1, K2, E2–E4]. A table holds the version of the tables, so a later change
  can upgrade them. An emptied date loses its body but keeps its Yjs document, or a
  stale tab would bring the deleted text back.
- The device side, without a page: what is kept, sent, retried and taken over from a
  closed tab [D1–D4, D6, N3, N6].
- Refuse requests that come from another website [U4].

Checks:

- A property test runs the real Durable Object class on Node's SQLite with lost
  replies, crashes, deletions, three devices and two tabs. The text includes emoji and
  kanji that take two UTF-16 units. It must fail for each of several faults put in on
  purpose.
- The same test runs against the local Worker, which is killed during saves.

### 3. Editor

- The page for one date: loading, typing, undo, waiting for the end of a Japanese
  conversion, and the two messages [E1, W1–W6, N2–N5, N8, S7, D5]. The layout and the
  English interface stay as they are [P1, P3].
- `/` asks the server for today and its body in one request [W1, E3].
- Formatting as a command [W3].

Checks: the scenarios of the prototype, as a script that drives headless Chromium.
It covers conversion, also between emoji and between rare kanji, text that arrives
late, two tabs, a closed tab, a hidden tab with unsent text, leaving the page at once,
and storage that fails.

### 4. First deploy

The owner takes part in this stage. Nothing real is written in the diary until it
has passed. Done on 2026-12-24: the owner reported no problem on the deployed app, and
the exported file was whole, with every body equal to its Yjs document.

- The owner sets up Cloudflare Access. Then deploy with `cf`.
- On the iPhone in Safari: type Japanese with the on-screen keyboard, switch to
  another app while text is unsent, use airplane mode, and edit the same date on the
  Mac.
- Leave a tab with unsent text in airplane mode, go online, and open a new tab. The new
  tab must show and send that text.
- Download the diary with `cf durable-objects export` and open the file [K4].
- Give the Durable Object a new name before the first real entry, so the test text and
  its history stay out of the diary.

### 5. Opening without a connection

- A Service Worker keeps the app's files, but no diary text [N1, D2]. It asks the
  network first, so that it never stands in front of Cloudflare Access, and then opens the
  kept page. It waits at most 3 seconds.
- Written by hand in about 80 lines. `vite-plugin-pwa` would bring Workbox, and the parts
  that matter here, the login and the files of the version before, would still be ours.
- It keeps every file of the build, including the formatter's wasm and the parts that
  load later. Otherwise they are missing offline or after a new deploy.

Checks: headless Chromium for opening offline and for a new version of the app. On
the iPhone: airplane mode.

### 6. Finding

- Calendar with marks, and the palette with search [F1–F4, N7].

Checks: search and calendar with 11,000 entries [Z1, Z2], and everything from the
keyboard alone.

### 7. Finish

- Read `docs/agents/*`, `AGENTS.md` and the glossary once against the new app. Move the
  reasons in "Chosen approach for saving" and "Chosen stack" there.
- Go through every requirement once and note how it was checked.
- Close the issues that no longer apply: 38, 42 and 43.

## History

One table, `history`, holds one row per kept body: `id`, `date`, `saved_at`, `reason`
and `body`. A row holds the whole text and not a difference, so it can be read as it
is. It is written in the same transaction as the save, so neither exists without the
other [K1, K2].

A save that changes the body first keeps the body it replaces, if one of these is true.
The first match gives the `reason`:

| `reason`                       | When                                              |
| ------------------------------ | ------------------------------------------------- |
| `merge-server`, `merge-device` | Edits made apart are merged. Both sides are kept. |
| `delete`                       | The new body is empty.                            |
| `shrink`                       | The save removes at least 100 characters.         |
| `interval`                     | The date's last row is at least 10 minutes old.   |

Nothing deletes rows. The owner reads and deletes them in Cloudflare's Data Studio, or
in the exported file. A day with an hour of writing makes about six rows, so 30 years
of such days with 2,000 characters each take at most about 0.4 GB.

## Choices made here

- **Device storage: `localStorage`.** A write finishes before the next key is
  handled, so a tab that crashes keeps what was typed. IndexedDB writes later. A date with
  2,000 characters takes about 20 KB.
- **One record per tab and date, owned through a Web Lock while the tab is visible.**
  The browser releases the lock when the tab dies. A tab also gives it up when it is
  hidden, because a suspended tab on an iPhone would hold unsent text that no other tab
  can send. When it is visible again, it takes the lock back, or loads the date again
  if another tab has sent the text.
- **No automatic save during a Japanese conversion,** except when the user leaves the
  page. Half-converted text has no use on the server, and each such save would add two
  history rows while the device is behind. The text is still kept on the device.
- **Undo is CodeMirror's own history.** Text from the server is marked so that undo
  skips it. This also covers text typed before the body arrived.
- **SQL written by hand in the Durable Object.** There are three or four tables and
  about six queries, which is less than the setup of Drizzle.
- **A browser test script in the repository.** The current tests have none, but
  conversion and leaving the page can only be checked in a browser.

## Risks

- Safari may order the conversion events differently from Chromium. Stage 4 shows
  this before the rest is built. If it does, the waiting in stage 3 changes, not the
  saving.
- Safari may clear unsent text after about a week without a visit. Opening the app
  once with a connection sends it.
- On the free plan, a search reads about 11,000 rows and a day allows 5 million, so
  about 450 searches. The palette waits 200 ms after the last key and must keep that.
- `cf` reached version 1.0 on 2026-12-08. If a deploy with it fails, Wrangler is the
  fallback.
