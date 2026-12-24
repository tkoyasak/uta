# Decisions

Why Uta is built the way it is, and what was tried and rejected. Read this before
replacing a library, or changing how text is saved or merged. Codes such as K2 point to
[requirements.md](../requirements.md).

## Saving

- **[Yjs](https://docs.yjs.dev/) merges the edits.** The app does not define its own merge,
  versions or conflict detection. The app passes edits between CodeMirror and Yjs itself,
  always as whole characters. The ready-made `y-codemirror.next` can split a character,
  such as 𠮷 or an emoji, and Yjs then replaces both halves.
- **Plain HTTP and no WebSocket.** Live updates are out of scope, and the reply is the
  confirmation in S5. A save sends only what changed. The whole document is sent when the
  device does not know what the server has, or when edits made apart are merged, because K2
  needs the device's body.
- **One Durable Object holds the whole diary.** There is one user, so one object is enough,
  and nothing has to be copied to a second database. Its SQLite storage and the Yjs merge
  are both synchronous, so saves cannot overlap.
- **The Yjs documents and the plain text are in separate tables.** A search then does not
  read past the Yjs data, which made it about 2.5 times faster in the prototype.
- **SQL written by hand.** There are few tables and queries, which is less than the setup of
  a query builder such as Drizzle.

Rejected:

- Asking the user which text to keep. The app would have to define its own protocol, and
  simulations of three drafts of one found lost or doubled text.
- `@codemirror/collab`. In the simulation, editors ended with different text when they
  received updates in smaller batches.
- The same tables in D1. The app would need its own check and retry for two saves at once.
- Zero does not accept writes without a connection. LiveStore expects all data to fit on
  the device, which D2 rules out.

## The device

- **`localStorage` for unsent text.** A write finishes before the next key is handled, so a
  tab that crashes keeps what was typed. IndexedDB writes later. A date with 2,000
  characters takes about 20 KB.
- **One record per tab and date, owned through a Web Lock while the tab is visible.** The
  browser releases the lock when the tab dies.
- **No automatic save during a Japanese conversion.** Half-converted text has no use on the
  server, and each such save would add two history rows while the device is behind. The text
  is still kept on the device.
- **Undo is CodeMirror's own history.** Text from the server is marked so that undo skips
  it. This also covers text typed before the body arrived.
- **The Service Worker is written by hand.** `vite-plugin-pwa` would bring Workbox, and the
  parts that matter here, the login and the files of the version before, would still be
  ours.

## Stack

- **React.** Solid was slightly ahead when both were built with the same features: its
  JavaScript was 282 KB instead of 323 KB (gzip), and the editor appeared 0.05 seconds
  sooner on a CPU slowed to a quarter. Upkeep decided. In December 2026, TanStack Router for
  Solid 2 was still a release candidate, and the shared lint rules only understood React.
- **Cloudflare's own tools instead of Void.** Void was chosen for its D1 schema, migrations
  and deploy, and D1 is no longer used. Void has no migrations for a Durable Object's
  tables. Without it, one setting says which requests run the Worker, and pages can carry
  security headers without running it.
- **Hono 5 for the HTTP API.** It matches the paths, and `@hono/arktype-validator` checks
  each request before its handler runs. `defineHandler`, Hono's newer way, was rejected. In
  5.0.3 it adds ArkType's errors to the type of a checked body. It also awaits only a real
  `Promise`, so a handler that returned a Durable Object call answered with the text
  `[object JsRpcPromise]`.
- **One copy of ArkType in the Worker.** `@hono/arktype-validator` recognizes a refusal with
  `instanceof`. With a second copy of ArkType that test fails, and refused input reaches the
  handler as if it were valid. The dev server made such a copy when it pre-bundled the
  package, so `vite.config.ts` excludes it there. `ark.json` then lets `@ark/aot` accept it.
  The refusals in `vpr test:worker` fail if this breaks.

## Known limits

- Two devices that change the same words can get them mixed or doubled [S2]. The history
  keeps both texts.
- Safari may clear unsent text after about a week without a visit. Opening the app once with
  a connection sends it.
- On Cloudflare's free plan, a search without a match reads one row per entry. With 11,000
  entries, a day allows about 450 such searches.
- An export can miss the newest writes. It shows the diary as it is now or was in the last
  30 days.
