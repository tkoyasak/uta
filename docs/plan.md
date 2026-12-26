# Plan for the rebuild

This page is the design of the app that [requirements.md](requirements.md) describes, and the
order in which to build it. Codes in brackets, such as S2, point to that page. Until the
rebuild is done, `docs/agents/` describes the app that runs now. The last stage moves what is
still useful here to `docs/agents/` and deletes this page.

"Measured" and "tried" below refer to throwaway prototypes, built on 2026-12-26 and not kept.

## Shape

One static page and one Worker with one table. The device owns the text while the user edits
it. The server only decides whether a save may replace what it holds.

| Part         | Choice                                                           |
| ------------ | ---------------------------------------------------------------- |
| Page         | Vite single-page app, Solid 2                                    |
| UI behavior  | ui-sdk (`@ui-sdk/solid`), including its `useShortcut`; plain CSS |
| Editor       | CodeMirror 6                                                     |
| Routes       | About 8 lines of our own over `history`, for `/` and `/$date`    |
| API          | Hono 5, called through `hono/client`                             |
| Input checks | Valibot with `@hono/standard-validator`                          |
| Database     | D1 with SQL written by hand; migrations with `cf d1 migrations`  |
| Drafts       | `localStorage` and Web Locks                                     |
| Formatting   | `packages/tidy-markdown`, as today                               |
| Tests        | Vitest, `@cloudflare/vitest-plugin`, fast-check, playwright-core |
| Tools        | Vite+, `cf`                                                      |

## Saving

```sql
CREATE TABLE entries (
  date TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version TEXT NOT NULL
) STRICT;
```

The device makes a new `version`, a UUID, for each save. With it goes `replaces`: every
version that this text is known to build on. Those are the version that was loaded and the
device's own later saves that had no answer. One statement decides:

```sql
INSERT INTO entries (date, body, version) VALUES (?1, ?2, ?3)
ON CONFLICT (date) DO UPDATE SET body = excluded.body, version = excluded.version
WHERE entries.version = excluded.version
   OR entries.version IN (SELECT value FROM json_each(?4));
```

If no row changed, the save is a conflict [S2]. The check and the write are one statement, so
two saves cannot pass each other, and no clock is involved [S6].

Rules for the device:

1. The draft is `{ body, replaces }` with a format number [D7]. It is written on every change.
   It is written again with the new version in `replaces` before that save is sent, so a crash
   cannot turn the device's own save into a conflict [S4].
2. Sending the same body again reuses its version and its `replaces`.
3. Only the answer to the newest save counts. Text counts as saved when that save is confirmed and
   the body is still the one it sent.
4. After a confirmation, `replaces` starts at the confirmed version.
5. The draft is deleted once its text is saved, but not while another save that it names may still
   be on the way. Such a save holds text that the user has undone since.
6. A refusal of the newest save is a conflict, unless the server holds the same text as this
   device, or the text that the device loaded. A second tab can store either again under a new version.
7. On a conflict, replacing the server's body means saving with its version as `replaces`.
   Loading it means dropping the draft [S3].

A simulation with late requests, lost requests and replies, crashes, several tabs and two devices
led to these rules. It runs in `tests/entries/`, against the Worker's own SQL. Rules 2 and 4 only keep
the requests small; without any one of the others, a test fails.

On the server:

- A blank body is stored as an empty one, and the row stays. If the row went away, a stale page
  could save the deleted text again as a new entry. The calendar and the search skip empty
  bodies [E2].
- The Worker computes today and refuses a later date [E3, E4].

## The entry on the device

`src/entries/entry.ts` holds one date as one of three states. It uses no Solid and no
CodeMirror, and gets the network, the storage and the time as arguments, so that tests can lose
replies and end tabs.

```ts
interface Save {
  body: string;
  version: string;
  replaces: Array<string>;
}

type EntryState =
  | { kind: "loading" }
  | {
      kind: "open";
      body: string;
      /** The last body that the server confirmed. Unknown for a draft of an earlier page. */
      saved: string | undefined;
      replaces: Array<string>;
      /** The newest save without an answer. */
      sent: Save | undefined;
    }
  | { kind: "conflict"; body: string; server: { body: string; version: string } };
```

- A save waits for 1 second without typing and for the end of a Japanese conversion [W2, W6].
  Leaving the page saves at once, with `keepalive`.
- A failed load or save is tried again until it works. After 30 seconds without a save, a
  message shows [C2, C3, S7].
- `/` shows today without a redirect. The date comes from the server's answer and then stays, so
  that a page left open does not move to the new day.
- When the page comes back to the front with nothing unsaved, the server's body is brought in
  as the smallest change, marked so that undo skips it [W4, W5].
- The conflict view shows both texts, because the one that is given up is not kept [S3].

`src/entries/leftovers.ts` saves the drafts of dates that are not open [D4]. An open editor
holds a shared Web Lock for its date, and this code takes an exclusive one only if it is free.
Without the lock, the editor would not know the version that another tab saved for it and would
come into conflict with its own text. A closed editor keeps the lock until its last save is
answered. On an iPhone, a suspended tab can keep the lock, so an editor waits 3 seconds for it at
most.

## API

| Request                  | Answer                                                              |
| ------------------------ | ------------------------------------------------------------------- |
| `GET /api/entries/:date` | `date`, `today`, `body`, `version`; `:date` may be `today`          |
| `PUT /api/entries/:date` | 200, or 409 with the server's `body` and `version`, or 422 if later |
| `GET /api/dates?from&to` | The dates that have an entry                                        |
| `POST /api/search`       | Matches, newest first, in pages [F3]                                |

- Search is a `POST` so that the searched text does not end up in logs with the URL.
- Every `/api` answer has `cache-control: no-store` [D1]. The Worker refuses a request whose
  `Sec-Fetch-Site` is not `same-origin` [U4].
- An inline script in `index.html` asks for today's entry before the JavaScript has loaded. This
  took the first load from 569 to 510 ms in the React prototype. A Content-Security-Policy
  with `script-src` would have to allow that script.

## Code layout

| Place                                     | Holds                                                |
| ----------------------------------------- | ---------------------------------------------------- |
| `migrations/`                             | The table. Tests apply the same files                |
| `worker/index.ts`                         | The HTTP API; exports its type for the client        |
| `worker/entries.ts`                       | All SQL                                              |
| `shared/`                                 | Date rules                                           |
| `src/entries/`                            | `entry.ts`, `draft.ts`, `leftovers.ts`, `api.ts`     |
| `src/features/{editor,calendar,palette}/` | One slice per feature                                |
| `src/routes.ts`, `src/main.tsx`           | The two paths, and the page that composes the slices |

`src/entries/api.ts` imports the API's type from `worker/index.ts`, with `import type` only. The
`uta/layers` rule has to allow this one import.

The calendar and the palette load after the editor. In the prototype, all the JavaScript in one
part was about 206 KB (gzip), and loading those two later left 133 KB for the first part. If such a
part is missing after a deploy, `vite:preloadError` triggers the reload of C4.

## Why these and not others

- **A single-page app, not SvelteKit, TanStack Start or Void Pages.** The same small diary was
  built six ways. From the second visit on, all were ready to type within 216 to 273 ms.
  Rendering on the server shows the text earlier, but typing waits for CodeMirror either way,
  and a draft on the device would then replace what the server rendered. There are two paths and
  four API routes, so loaders and server functions have little to do.
- **Not Void as a base.** It had 53 stable releases in 90 days, and `cf` covers what this app
  needs from it.
- **D1, not a Durable Object.** The object was chosen because the Yjs merge and the write had
  to happen without another save in between. One conditional statement now does that.
- **No ORM.** There is one table, and the statement that matters is SQL in any case.
- **Valibot, not ArkType.** ArkType needs a build plugin, and two settings that keep a second copy
  out. Four routes do not earn that.
- **`useShortcut`, not TanStack Hotkeys.** ui-sdk already brings it, and it saved 12 KB. In the
  prototype, Mod-S stayed silent behind the open palette.
- **No router package.** `@solidjs/router` added 9 KB for two paths.
- **`@cloudflare/vitest-plugin`.** It is the new name of `@cloudflare/vitest-pool-workers`, which
  gets no more updates. With `config: true` it reads `cloudflare.config.ts`. Under `vp test` it
  works only with a single copy of Vitest, so keep the `overrides` for `vite` and `vitest` in
  `pnpm-workspace.yaml`. With two copies, it fails with "failed to find the current suite".
  `vitest.config.ts` holds the test settings, apart from the app's `vite.config.ts`.

## Order

The app is written from scratch. The code before it is deleted in the first stage and is not a
model for the new one. `packages/tidy-markdown` stays, because it only builds a library.

Every stage ends with `vpr check`, `vpr test` and `vpr build` passing.

1. **Base, table and API.** Delete the old app. Set up the tools, the migration, the SQL and the
   four routes. Tests run the Worker with a local D1: a stale save, a repeated save, a deletion, a
   later date, a request from another website, and search with 11,000 rows [Z1, Z2].
2. **Three parts that do not depend on each other.**
   - The entry on the device: `src/entries/` without a page. A property test loses and delays
     requests, loses replies, ends tabs and uses two devices. It must fail when any one of the
     rules under "Saving" is taken out.
   - The editor: CodeMirror, undo, conversion, bringing in the server's body, and formatting.
   - Finding: the calendar and the palette.
3. **The page.** The two paths, the messages, the conflict view, and loading the calendar and the
   palette after the editor. Browser tests cover typing, conversion, lost connections, conflicts,
   and everything from the keyboard.
4. **Review and docs.** Someone who did not write the code tries to break it. Then rewrite
   `docs/agents/`, `AGENTS.md` and the glossary, and delete this page.
5. **Deploy, with the owner.** Create the D1 database, apply the migration, deploy, and try
   Japanese input on the iPhone. Delete the old Durable Object with its diary only after the
   owner confirms it again.

## Risks

- **Devices keep the old app.** It is deployed at `uta.tkoyasak.dev` with a Service Worker, which
  answers with the page that it stored when the network is slow. Removing `sw.js` does not remove
  it, so the new app serves a `/sw.js` that deletes the caches and unregisters itself.
- **ui-sdk is a beta** with 23 releases in 90 days. Pin the exact version.
- **Not checked yet:** Safari on an iPhone, lint rules for Solid 2 in oxlint, and whether
  `cf deploy` removes a Durable Object class or needs an extra step.
