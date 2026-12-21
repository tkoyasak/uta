# A from-scratch design for writing and syncing entries

Written 2026-12-21 and revised twice the same day. This ignores the current
implementation and asks what the best design is for Uta's job: one person
keeping a diary for decades, from a Mac and an iPhone, sometimes without a
network. Background research is in [edit-conflicts.md](edit-conflicts.md).

The first version let any device merge into a revision graph. The second kept
a linear history of plain-text snapshots that the server ordered and that
devices merged by sentence. This version uses Yjs. [Review](#review) lists
what failed in the earlier two.

## Requirements

1. No keystroke is ever lost, whatever the network, the tab or the OS does.
2. Opening the app does not need the network. Writing works offline in any
   date that has a copy on the device, and in any date that had no entry when
   the device last synced, which covers today.
3. A device that has been idle or offline catches up without the user doing
   anything, and an open tab shows edits made on the other device.
4. Concurrent edits merge without asking. No typed character is lost. When
   both devices rewrote the same sentence while apart, the merge can mix them,
   and each device's own text stays recoverable from the history.
5. Past versions can be recovered: the text at least every 10 minutes of
   editing, and each device's own text from before a merge.
6. The diary outlives the app: it can always be exported as plain Markdown
   files, without the app's code.
7. No decision depends on comparing device and server clocks.
8. A day whose body is empty or only whitespace has no entry: no calendar dot,
   no search hit, no exported file.

## Decision

Keep each entry as a Yjs document, persisted on the device with `y-indexeddb`,
bound to the editor with `y-codemirror.next`, and synced with Yjs's
`y-websocket` client to one Durable Object per date. That Durable Object is a
subclass of `y-durableobjects`' `YDurableObjects`, reached through its Hono
route, and writes the plain text to D1, which stays the read model for search,
the calendar, history and export.

Every piece that merges, relays or stores text is a published library. Uta's
own code adds the stored acknowledgement, the seeding, and the plain-text side:
the D1 rows, the history and the export. The snapshot design
needed its own sync protocol, and the review of that protocol found two holes
that show up in everyday use: one loses keystrokes, and one asks the user to
choose between two versions of their own text (see [Review](#review)). A CRDT has
neither hole, because every tab and every device is a replica whose updates
always merge.

The cost is requirement 4. Yjs merges by character, so two rewrites of one
sentence mix into text that neither device wrote. These are the second
design's cases, each side's edit applied as the minimal character edits an
editor makes (Yjs 13.6.33, `node yjscases.mjs`):

| Concurrent edits                                       | Yjs result                    |
| ------------------------------------------------------ | ----------------------------- |
| Same time rewritten: 10:30 to 11:30 and to 10:45       | 11:45                         |
| Same date rewritten: 12月3日 to 12月5日 and to 11月3日 | 11月5日                       |
| One deletes a sentence, the other rewrites it          | 朝は晴れ。雪                  |
| Sentence inserted before one the other rewrote         | X。おい。まずいしいご飯晴れ。 |
| Both rewrite one sentence                              | 今日はとても少し眠い。        |
| Neighbouring sentences, punctuation and next word      | merged as each side wrote     |
| One deletes a sentence, the other appends one          | merged as each side wrote     |

Mixing needs both devices to edit the same sentence while they cannot reach
each other. With both online, each edit reaches the other device within a
second, so the user sees the other text before typing over it. Requirement 5
keeps both sides' text, so a mixed sentence can be put right by hand.

## Data

On the device:

- One `Y.Doc` per date with one `Y.Text` named `body`, persisted by
  `y-indexeddb` in a database named after the date.
- An index of the dates that have an entry, refreshed from D1 at each online
  start, and the set of dates with edits the server has not yet stored.

On the server:

- One Durable Object per date, named by the date. `y-durableobjects` keeps
  the document's updates in its SQLite storage and rewrites them as one row
  about every 256 KiB of changes. Those rows are the source of truth.
- D1, written only by those Durable Objects:

```sql
create table entries (
  date text primary key,
  body text not null, -- never whitespace only
  created_at text not null,
  updated_at text not null
) strict;

create table entry_versions (
  date text not null,
  body text not null,
  saved_at text not null, -- informational only (requirement 7)
  source text not null, -- 'server' or 'device'
  primary key (date, saved_at, source)
) strict;
```

`entries` is today's table, unchanged.

## On the device

- Typing: `y-codemirror.next` turns each edit into a Yjs update, and
  `y-indexeddb` stores it before the network sees it. Undo is Yjs's
  `UndoManager`, which the binding wires up. Formatting already dispatches the
  minimal change, so it is an ordinary edit.
- Tabs: every tab is its own replica. The `y-websocket` provider relays
  updates between tabs over a `BroadcastChannel` by default (`disableBc:
  false`), which also works offline, and every tab writes to the same
  IndexedDB database. Two tabs of one date therefore merge like two devices.
- Opening a date:
  - With a copy on the device, the editor opens at once, online or not.
  - Without a copy and without the server, if the index says the date had no
    entry, the editor opens a new empty document. Online, the editor waits for
    the server instead: D1 and the index lag the Durable Object by seconds, so
    they cannot say the date is empty. If the other device wrote that date meanwhile, the
    two texts end up side by side, in an order Yjs picks from the two client
    IDs, with nothing doubled (measured, `node yjsseed.mjs`).
  - Otherwise the date needs the network, and the editor stays read-only until
    the provider reports `synced`. Typing before then would put the text
    beside the server's instead of inside it.
- A client never inserts text that it did not get from the editor. Inserting
  the D1 body into a new document on a device would duplicate it once the
  server's copy arrives.
- Eviction: a date's database is deleted (`clearData`) when the date has
  not been opened for 30 days, has no unstored edits, and `/stored` covers
  its whole document. A copy the server lacks is marked as unstored instead,
  which repairs a mark that two tabs lost between them. Every tab that has a
  date open holds the date's Web Lock in shared mode, and eviction deletes
  only while it holds that lock alone, so no tab loses the database under
  its editor. A deleted date then
  follows the rule for dates without a copy. Keeping the last month bounds the
  number of IndexedDB databases on the iPhone.
- Views: the calendar dots read the index plus the dates with unstored edits
  whose text is not whitespace only. Search asks D1, so it needs the network.
- App shell: a service worker caches the app, so it opens without a network.
  It asks the network first for a page and falls back to the cached shell.
  "Today" is computed on the device in `Asia/Tokyo`.

## Sync

- The provider connects for the open date, and at each online start and
  reconnect for every date with unstored edits, so offline writing reaches the
  server without the user opening those dates again. Leaving a date that
  still has unstored edits hands it to the same background sync, which keeps
  retrying, because an outage of the server or of the Wi-Fi's uplink fires
  no `online` event.
- Before each connection of a date with unstored edits, the device sends its
  current text to be stored as a `device` version. The client reconnects
  itself after every close, including the closes `y-websocket` makes when a
  socket falls silent, so no connection skips this step. If the merge then mixes a
  sentence, the device's own wording is in `entry_versions` (requirement 5).
- Stored acknowledgement: the Yjs sync protocol does not acknowledge updates,
  so the device asks. Once the provider reports `synced`, the device requests
  `/sync/<date>/stored` over HTTP, and the Worker calls the Durable Object's
  `stored()` RPC method. It answers with a Yjs snapshot of the document in
  memory, which is its state vector and its delete set. When
  `snapshotContainsUpdate` finds the device's whole document in that snapshot,
  the date leaves the set of unstored edits. Until then eviction keeps it, and
  the next sync sends whatever the server lacks.
- A state vector alone is not enough. Deleting text adds to the delete set and
  moves no state vector, so a deletion made offline would look stored, and
  eviction would drop it.
- The answer must never claim an update that a crash could lose, so the class
  passes `flushInterval: 0`. `y-durableobjects` then writes each update to
  SQLite in a microtask, before the Durable Object takes its next event, and
  the
  [output gate](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#understand-how-input-and-output-gates-work)
  holds the answer until that write is durable. The default, 1000, collects
  updates for up to a second, and its README says a crash loses them. The
  request travels apart from the socket, so it can arrive before the updates.
  That only means asking again.
- Measured locally with `vite dev` (see [Review](#review)):
  - 300 bursts of edits were each covered on the first ask.
  - 50 reconnects that each carried 20 offline edits were all covered. An
    edit made after disconnecting was never covered.
  - The server was killed with `SIGKILL` while a client kept editing and
    asking. With `flushInterval: 0`, every acknowledged edit was there after
    the restart, in 7 of 7 runs. With the default, acknowledged edits were
    missing in 7 of 7 runs, from 106 to 278 characters each time.
  - Against the app itself, a deletion made offline was not stored until the
    device reconnected (`ack/app-check.mjs`).
- Login: Cloudflare Access sessions last one month (see
  [auth](../agents/auth.md)). Opening the app online reaches Access, which
  sends a lapsed session to its login page. A tab already open never does,
  so a socket or request that Access refuses must show a "log in again"
  state, not look like being offline.

## Server

```ts
class EntryDocument extends YDurableObjects<{ Bindings: Env }> {
  // constructor: super(state, env, { flushInterval: 0 })
  // onStart: super.onStart(), then for a date with an old D1 body and no
  //   stored updates, apply that body inserted with clientID 0, then listen
  //   to document updates to set an alarm if none is set
  // stored: the snapshot in memory, its state vector and delete set
  // alarm: upsert or delete the entries row, append a server version when due
}
```

- Routing: `src/server.ts`, TanStack Start's own server entry, exports the
  class and sends `/sync/*` to a Hono app and everything else to TanStack's
  handler. The Hono app mounts `yRoute` at `/sync` and a `GET
  /sync/:date/stored` that calls `stored()`. `cloudflare.config.ts` exposes a
  Worker's own classes through `ctx.exports` rather than `env`, so `yRoute`
  gets the namespace from the `exports` import of `cloudflare:workers`.
- Seeding: a date that has a D1 body but no stored state gets that body,
  inserted by a document whose `clientID` is 0. Two seeds of the same body are
  then the same Yjs items, so a seed repeated after a crash merges into one
  copy. With a random `clientID` the text doubled (measured, `node
  yjsseed.mjs`). Clients get random IDs, so they do not collide with 0.
- D1 is written by an alarm a few seconds after an update, so it trails the
  stored updates. A crash before the alarm runs leaves D1 one write behind,
  and the alarm, which survives restarts, repairs it. A whitespace-only body
  deletes the `entries` row (requirement 8).
- Server versions: the alarm appends the body to `entry_versions` when it
  differs from the newest version and that version is more than 10 minutes
  old, and the last socket closing does the same without the 10 minutes.
- The alarm and the last close run one at a time. D1 calls do not hold the
  Durable Object's input gate, so the two interleaved: 6 of 20 closes timed
  near the alarm recorded the same version twice, and an older body could
  reach D1 last. After serializing, 0 of 56 did.
- Boundary checks: the room name must be a valid date no later than tomorrow in
  `Asia/Tokyo`. Allowing tomorrow keeps a device whose clock runs a little
  ahead from being refused at midnight (requirement 7). The UI still disables
  future days.
- Cross-site requests: `/sync` reaches Hono before TanStack Start, so it
  skips the CSRF check that server functions get. It applies the same rule
  itself: `Sec-Fetch-Site` must be `same-origin`, or else `Origin` must be
  the app's own. Without it, a page on another site could open the socket
  with the owner's Access cookie, if the browser sends it.
- Export: a daily job writes each `entries` row to object storage as
  `YYYY/MM/DD.md`, removes files of entries that no longer exist, and writes
  `entry_versions` as JSON lines (requirement 6). Access stays in front of
  everything.

## Invariants to test

Written as property tests over random edits on several replicas, tabs going
offline, duplicated and reordered messages, and Durable Object restarts:

- Convergence: once every replica has synced, all replicas, the stored state
  and the `entries` row hold the same text.
- No loss: a date never leaves the set of unstored edits, and is never
  evicted, while the stored state lacks one of its updates, deletions
  included.
- Seeding: seeding a date any number of times, interleaved with client edits,
  leaves the body once.
- Requirement 8: an `entries` row exists exactly when the text is not
  whitespace only.

## Moving from the current app

Uta has one user, so it switches in one step, with no period where both
designs run.

- No data moves at the switch. Each date's Durable Object seeds itself from
  the D1 body on its first load.
- The same change removes `saveEntryBody`, `createAutosave`, the `localStorage`
  draft, its restore dialog and the route's `gcTime: 0`.
- Text typed before the switch but never saved is kept (requirement 1). On its
  first start the new client reads each `uta:draft:<date>` key. A draft whose
  body differs from the synced text is appended after a blank line, then the
  key is deleted, and the date's unstored edits carry the text to the server.
  One tab at a time picks up drafts, under the `uta:drafts` Web Lock. The draft's base is unknown, so applying it as an edit could
  undo the other device's later changes. Appending loses nothing, and the user
  removes the duplicate.
- Ship the server and the new client together. While the old editor still
  saves through `saveEntryBody`, a date whose Durable Object has already
  loaded never sees those saves, and its next alarm writes the older body
  back over them.
- Close tabs of the old app before deploying. An old tab keeps writing drafts
  after its saves start failing, and each one would be appended again.

## Alternatives considered

| Design                                                   | Why not here                                                                                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Own Durable Object on `y-protocols`                      | Worked: an 81-line prototype passed the burst, reconnect and restart tests (commit `b33fc1c4`), but not the later `SIGKILL` test, which it never ran. Not chosen so that Uta relies on a published server rather than its own protocol code |
| `y-partyserver` for the server and the provider          | No commits since 2026-08-03 and no release since 2026-04-24. Its room routing needed a wrapper for `ctx.exports`, and its debounced save forced the stored acknowledgement through a custom message on the socket                           |
| Linear history of snapshots, sentence merge (2nd design) | Asks when both devices changed the same sentence, but needs its own sync protocol, and the review found that protocol losing and garbling text                                                                                              |
| Loro document per entry                                  | Non-interleaving and branches help several authors, not one. Costs a 987 KB gzipped wasm (measured)                                                                                                                                         |
| Character IDs with server reconciliation (Weidner 2025)  | Needs the server for every edit, so offline editing becomes long reconciliation                                                                                                                                                             |
| Server as source of truth with a version check           | Fixes lost updates but not offline writing, and turns every divergence into a dialog                                                                                                                                                        |
| Revision graph where any device merges (1st design)      | Two devices can resolve one conflict differently, and several common ancestors need a rule                                                                                                                                                  |

## Risks and open questions

- Unverified: that Cloudflare Access passes the WebSocket upgrade with its
  cookie. The Access cookie on the app's domain defaults to `SameSite=None`,
  and a browser sends it with a same-origin WebSocket handshake, so the
  handshake should reach the Worker like any other request (inferred from the
  [authorization cookie](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/)
  and [WebSockets](https://developers.cloudflare.com/network/websockets/)
  pages). On 2026-12-21 `uta.tkoyasak.dev` did not resolve, so there was
  nothing to test against. Check it at the first deploy: send an upgrade
  request with `Cookie: CF_Authorization=` and the token from
  `vpx cf access token`, and expect the Worker's answer rather than a redirect
  to the Access login page.
- `y-durableobjects` 2.0.0 and 2.1.0 came out on 2026-12-16, after no release
  since 1.0.5 in 2025-08, and one person maintains it. The prototype pins
  2.1.0, installed with a one-time `minimumReleaseAgeExclude` because it was
  younger than the 7-day minimum release age. The Durable Object follows the
  y-websocket protocol, so the own-server prototype at commit `b33fc1c4` can
  replace it without touching the device.
- `flushInterval: 0` writes one SQLite row for each update, where the default
  batches a second of typing into one row. The stored acknowledgement depends
  on it. The cost stays inside the
  [included allowances](https://developers.cloudflare.com/durable-objects/platform/pricing/)
  by a wide margin (estimate, assuming 2,000 characters a day and up to 5
  updates per character for input method composition, deletes and
  formatting):
  - Rows written: up to 10,000 a day, plus one `setAlarm` row per alarm. The
    Workers Free plan allows 100,000 a day, and Workers Paid includes 50
    million a month.
  - Requests: incoming WebSocket messages count at 20 to 1, so about 500 a
    day, plus a few connections and `stored()` calls. Free allows
    100,000 a day.
  - Duration: `y-durableobjects` accepts sockets with the hibernation API, and
    with `flushInterval: 0` no save timer keeps the object awake, so an idle
    connection costs nothing.
  - Stored data: a diary of about 7 MB against 5 GB included.
- Formatting on both devices while they are apart can insert the same text
  twice, such as a blank line, because a CRDT keeps both insertions. The next
  format removes it (inferred).
- A sentence mixed while the devices were apart is not flagged. A later step
  could compare the `device` version with the merged text by sentence, using
  the second design's merge prototype in [diary-sync/](diary-sync/), and point
  at the sentences that changed on both sides.
- The 10-minute version interval and the 30-day eviction window are guesses.
  Tune them from the number of versions per day and from IndexedDB usage on the
  iPhone.

## Review

The prototypes behind every number in this document are in
[diary-sync/](diary-sync/). Install them outside the pnpm workspace with
`vp install -- --ignore-workspace` in that folder. `node yjscases.mjs` and
`node yjsseed.mjs` check this design. The stored acknowledgement runs in
`ack/`, its own package: install it the same way and start `vpx vite dev
--port 5191`. Then run `node bursts.mjs 300` and `node offline.mjs 50`. For
the crash test, run `node durable.mjs write <file>`, kill the server's
`workerd` with `SIGKILL` a few seconds later, restart it, and run `node
durable.mjs check <file>`. `SYNC_PATH=batched` runs the same tests against the
default `flushInterval`. `app-check.mjs` checks the app's own server: start
the app with `vpr dev --port 5191` and run `node app-check.mjs <file>` with the
local D1 `.sqlite` file that has `entry_versions`. `node sentcheck.mjs`, `node linsim.mjs`
and `node compare/run.mjs` belong to the second design: its sentence merge,
its simulator and its library comparison. The second design's full text is in
the history of this file, up to commit `c2deedd`.

Three models (Opus, Sonnet, Haiku) reviewed the first version adversarially,
each proving every finding with a prototype:

| Finding                                                                         | Cause                                     | Resolution in the second design                  |
| ------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Rewrites of the same word merged silently into values neither device wrote      | Characters do not know words              | Sentence units                                   |
| Edits to neighbouring sentences asked                                           | `diff3Merge` joins touching edits         | Own conflict rule: only overlapping edits ask    |
| Both devices' first save of a day always asked                                  | No common ancestor                        | First-save rule: join as paragraphs              |
| Two resolutions of one conflict gave two common ancestors and diverging results | Any device could merge                    | Linear history ordered by the server             |
| Two rows of the merge table could apply, with results depending on order        | A new head need not descend from the base | Linear history makes it always descend; one rule |
| Empty bodies and opening a date without typing were unspecified                 | Not designed                              | Requirement 8 and the commit rule                |

A review of the second design found the following. The first three came from
its own protocol and merge, which this design does not have. The rest apply
to any offline design and are handled above.

| Finding                                                                                                      | Cause                                                                                      | In this design                             |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------ |
| A device merged its own accepted revision as the other side's and asked about text it kept typing (measured) | A pulled head equal to the device's pending revision was not treated as an acknowledgement | No revisions to acknowledge. Updates merge |
| Two tabs on one device overwrote each other's working copy                                                   | One working copy per device, shared through IndexedDB                                      | Each tab is a replica                      |
| Choosing one whole version at a conflict dropped the other side's edits to other sentences (measured)        | Conflicts resolved per entry, not per region                                               | No conflict choice                         |
| A date the server took as future had no answer, so a device clock slightly ahead looped at midnight          | Only "accepted" and "stale" answers                                                        | The server allows tomorrow                 |
| A lapsed Access session looked like being offline                                                            | The cached shell never meets the Access login page                                         | "Log in again" state                       |
| Leftover drafts at the switch could undo the other device's later edits                                      | A draft's base is unknown                                                                  | Drafts are appended                        |
