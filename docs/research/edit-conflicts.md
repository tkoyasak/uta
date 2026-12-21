# Concurrent edits to one entry

Researched 2026-12-21. How should Uta decide what an entry's body is when two
copies of the editor change it independently? This note surveys the families of
algorithms for that problem and picks the one that fits Uta.

## The situation

- One user, two devices (Mac browser, iPhone web app), possibly several tabs.
  The app is online-only and the server is the single source of truth
  ([overview](../agents/overview.md)).
- Each editor sends the whole body: `saveEntryBody` upserts it unconditionally
  (`upsert_entry.sql`). Whichever save reaches D1 last wins.
- One editor never races itself: `createAutosave` keeps one save in flight and
  sends edits made meanwhile in a follow-up save.

The gap is between editors. Open a date on the Mac and leave the tab open.
Write more on the iPhone. Type one character in the Mac tab: its next save
replaces the iPhone's text with the Mac's older copy plus that character, and
nothing tells the user. This is the "lost update" problem
([RFC 9110 §13.1.1](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.1)).
The `localStorage` draft does not help: it holds the Mac's own text, which did
reach the server.

## The design space

From least to most machinery.

| Approach                     | What decides the result                                                         | What Uta would need                                             | Fit                                    |
| ---------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------- |
| Last write wins (today)      | Arrival order at the server                                                     | Nothing                                                         | Loses the other device's text silently |
| Optimistic concurrency       | The server refuses a write based on a stale version                             | A version per entry, a guarded write, a conflict UI             | Good                                   |
| Three-way merge on conflict  | diff3 against the version both copies started from                              | The above, plus the base text on the client and a merge library | Optional add-on                        |
| Differential synchronization | Continuous diff and fuzzy patch cycles per client                               | A shadow copy per client on the server, a sync loop             | Built for live co-editing              |
| Operational transformation   | A central server orders operations; clients transform theirs against newer ones | An operation log, a push/pull channel                           | Built for live co-editing              |
| CRDTs                        | Every replica merges operations deterministically, no central order needed      | CRDT state stored instead of plain text, a sync channel         | Built for offline and peer-to-peer     |

### Last write wins

The register keeps whichever value arrived last. It is what an upsert does, and
it is fine as long as only one copy is being edited. It never asks the user,
so a stale copy overwrites newer text.

### Optimistic concurrency control

Each entry carries a version. A client remembers the version it last read or
wrote and sends it with each save. The server writes only if the stored
version still matches; otherwise it refuses and the client must resolve. HTTP
models this as `If-Match` with an entity tag and a `412 Precondition Failed`
answer ([RFC 9110 §13.1.1, §15.5.13](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.13)).
Nothing merges automatically; the method only guarantees that no write is
applied over a version its author never saw.

In SQLite the check is the write's own `WHERE`, and `RETURNING` reports whether
it happened, so check and write are one atomic statement
([SQLite UPSERT](https://sqlite.org/lang_upsert.html): a false `WHERE` turns
`DO UPDATE` into a no-op). D1 also reports the affected row count in
`meta.changes` ([D1 result object](https://developers.cloudflare.com/d1/worker-api/return-object/)).

### Three-way merge (diff3)

Given the base both copies started from and the two edited copies, diff3
applies the edits that touch separate regions and reports a conflict where
both changed the same region. It is what Git does for text. Khanna, Kunal and
Pierce show that its intuitive guarantees hold less often than people expect:
it is not idempotent, and "well-separated" edits can still conflict
([A Formal Investigation of Diff3, FSTTCS 2007](https://www.cis.upenn.edu/~sanjeev/papers/fsttcs07_diff3.pdf)).
For a diary, where the same day is rarely edited on two devices, a merge that
falls back to asking the user is acceptable. `node-diff3` (4.0.0) implements it
in TypeScript.

### Differential synchronization

Each client and the server keep a shadow copy of the other side's last known
text and repeatedly exchange diffs, applied with a fuzzy patch
([Fraser, DocEng 2009](https://neil.fraser.name/writing/sync/eng047-fraser.pdf)).
It works on plain text with no operation log, which suits a full-body model,
but it is a continuous sync loop with per-client server state: a design for
several people typing at once.

### Operational transformation

A central server assigns one order to all changes. A client whose changes were
based on an older version transforms them against the newer ones and submits
them again. CodeMirror 6 ships this as `@codemirror/collab`: the authority
stores the list of updates and the current document, the version is the length
of that list, and a stale push is either rejected or rebased
([CodeMirror collab example](https://codemirror.net/examples/collab/)). Uta
already uses CodeMirror, so this is the cheapest route to live co-editing, but
it replaces "store the body" with "store an update log" and needs a push/pull
channel (on Cloudflare, a Durable Object per entry).

### CRDTs

Replicas exchange operations that commute, so every replica converges without
a central order, including after long offline periods. Yjs implements YATA
([Nicolaescu et al., GROUP 2016](https://dl.acm.org/doi/10.1145/2957276.2957310))
and binds to CodeMirror 6 through `y-codemirror.next`. Fugue fixes the
interleaving of text inserted concurrently at one position
([Weidner and Kleppmann, TPDS 2025](https://arxiv.org/abs/2305.00583)).
Eg-walker keeps the event graph and computes CRDT state only while merging,
avoiding both slow OT merges after long divergence and the memory cost of
loaded CRDTs ([Gentle and Kleppmann, EuroSys 2025](https://arxiv.org/abs/2409.14252)).
CRDTs are the basis of local-first software
([Kleppmann et al., Onward! 2019](https://www.inkandswitch.com/essay/local-first/)).
Uta's scope rules out offline use and sync, which is the problem CRDTs solve;
adopting one would mean storing CRDT state instead of the plain body that
search and D1 Time Travel rely on.

## Since 2024

The field moved in three directions: cheaper merging of long-diverged copies,
simpler designs for apps that have a central server anyway, and treating
divergence as branching that people review.

### Merging long divergence cheaply

Eg-walker stores the edit history as plain index-based operations, like OT,
and builds a temporary CRDT only for the part of the history where branches
diverged, discarding it after the merge. The paper reports that the best CRDTs
use more than ten times the memory of OT to view and edit a document, and that
OT is slow to merge branches that diverged far
([Gentle and Kleppmann, EuroSys 2025](https://arxiv.org/abs/2409.14252)).
A Japanese walkthrough from OT through RGA to Eg-walker, with a MoonBit
implementation sketch, is
[MoonBit_JP, 2026-01-26](https://zenn.dev/moonbitlang/articles/463d2abd94ce8e).

Libraries followed:

- Loro reached 1.0 in October 2024 with a stable encoding and version-control
  features (checkout, forks, shallow snapshots)
  ([Loro 1.0](https://loro.dev/blog/v1.0)). It combines a Fugue-based CRDT
  core with Eg-walker-inspired techniques, and its authors note that it is not
  the paper's algorithm as such. `loro-crdt` is at 1.13 in December 2026.
  Lomo is a MoonBit port that keeps Loro's binary format (per the MoonBit_JP
  article).
- Automerge 3.0 (July 2025) keeps the compressed history format in memory
  while a document is open: pasting Moby Dick took 700 MB in Automerge 2 and
  1.3 MB in Automerge 3, with the same file format as before
  ([Automerge 3.0](https://automerge.org/blog/automerge-3/)).
- Fugue defines maximal non-interleaving, so two passages typed concurrently
  at one position do not come out character-interleaved
  ([TPDS, November 2025](https://arxiv.org/abs/2305.00583)). Loro builds on it.
- ESBT bounds the growth of position identifiers in long, highly concurrent
  sessions with an extended Stern-Brocot tree
  ([arXiv 2607.28101, July 2026](https://arxiv.org/abs/2607.28101)).

### Simpler designs when a server exists

Weidner argues that an app with a central server does not need a CRDT or OT.
Give every character an immutable ID. Clients send "insert these characters,
with these new IDs, after character X" and "delete character X". The server
applies operations literally in arrival order and keeps deleted characters as
tombstones so late references still resolve. A client with unacknowledged
edits undoes them, applies the server's operations, and redoes its own
("server reconciliation"); a simpler client waits for acknowledgement before
accepting remote edits
([Collaborative Text Editing without CRDTs or OT, 2025](https://mattweidner.com/2025/05/21/text-without-crdts.html)).
The server may also refuse or rewrite an operation, which algebraic CRDT and
OT rules do not allow. The paper version introduces the TypeScript library
Articulated for compact ID storage and shows that one decentralized variant is
equivalent to RGA
([Text Editing with Character IDs, arXiv 2612.25200, October 2026](https://arxiv.org/abs/2612.25200)).

A counterpoint from the OT side: Sun et al. argue that CRDTs follow the same
general transformation approach as OT, that their operations are not natively
commutative for text editors, and that most working co-editors use OT
([CSCW 2020](https://arxiv.org/abs/1905.01302)).

### Divergence as branches

Ink & Switch's Upwelling combines live editing with private drafts merged when
their author is ready, and stresses reviewing proposed changes
([Upwelling, 2023](https://www.inkandswitch.com/upwelling/)). Kleppmann notes
there that most CRDT research assumes concurrency comes from network delay,
while in Upwelling it also comes from independent branches. Its successor
Patchwork, built on Automerge, explores lightweight branching, diffs and
AI-proposed branches for prose
([Patchwork notebook, 2024](https://www.inkandswitch.com/patchwork/notebook/2024-version-control/)).

### On Cloudflare

Live sync on Workers means one Durable Object per document holding WebSockets.
`y-partyserver`, maintained in Cloudflare's PartyKit repository, provides a
Yjs server as a Durable Object with `onLoad` and `onSave` hooks for external
storage ([README](https://github.com/cloudflare/partykit/blob/main/packages/y-partyserver/README.md)).

### What this changes for Uta

Uta's stale tab is a branch, not a network race: two copies diverge for hours,
then one saves. That is the case Upwelling describes and the case Eg-walker
optimizes. It does not change the recommendation below:

- Every algorithm above that merges automatically needs the edit history or
  per-character IDs. Uta stores only snapshots of the body, so the only merge
  available without changing storage is a diff3 against the base snapshot.
- Live sync (Yjs, Loro, OT) would avoid most divergence by keeping both copies
  connected, at the price of a Durable Object per entry and a body stored as
  CRDT state or an operation log instead of plain text.
- If Uta ever needs automatic merging of concurrent edits, Weidner's character
  IDs with server reconciliation fit its central server best: the server stays
  in charge, and operations can be checked like the current `SaveEntryInput`.
  Loro is the choice if offline editing ever comes into scope.

## Recommendation

Use optimistic concurrency, and resolve a refused save by asking the user.
Leave merging and live sync out.

- It closes the only real gap, the stale tab, with one guarded statement and
  one dialog.
- It keeps the body as plain text in D1 and keeps `createAutosave` as it is:
  one save at a time means each save's result can carry the version the next
  save is based on.
- OT and CRDTs solve live co-editing and offline sync, which one person on two
  devices does not do.

### Sketch

Version: an integer column `version`, incremented on every write. `updated_at`
could serve, but it is a millisecond timestamp from the request and only an
integer guarantees two writes never share a value.

Writes, prototyped in SQLite 3.51:

- Base version known: `update entries set body = :body, version = version + 1,
  updated_at = :at where date = :date and version = :base returning version`.
  No row returned means the entry changed or was deleted since the client read
  it.
- No entry when the client opened the date: `insert ... on conflict (date) do
  nothing returning version`. No row returned means another device created it.
- Empty body: `delete from entries where date = :date and version = :base`.

Do not use the single upsert with a guarded `DO UPDATE`: when another device
has deleted the entry (an empty body deletes it), the upsert takes its insert
path, which has no guard, and resurrects the stale text. The prototype
reproduced this.

Client: `saveEntryBody` returns the new version, or a conflict carrying the
server's current body and version. On conflict, autosave stops as on a failed
save, the local text stays in the `localStorage` draft, and a dialog offers:

- Load the other device's text (the draft keeps ours, so it can still be
  restored).
- Overwrite with ours (save again based on the version the conflict returned).

A later step could first try a diff3 merge with the opened body as base and
show the dialog only when it reports a conflict. That needs the base text kept
in the client, and it is worth adding only if conflicts turn out to happen.

## Without infrastructure limits

The recommendation above keeps today's storage and servers. If those were free
to change, the design that serves a diary best is local-first: each device
holds the entry as a Yjs document, writes every keystroke to IndexedDB, and
syncs live with one Durable Object per entry date.

### Why this shape

The hard cases for one person on two devices are a tab left open on the other
device and an iPhone that loses the network. Live sync keeps an open tab up to
date, so it stops diverging. A CRDT merges what diverged offline without
asking. Persisting each keystroke locally makes a lost save impossible, so the
autosave queue, the `localStorage` draft and its restore dialog all go away.
Sync is idempotent: both sides send what the other's state vector lacks, so a
retry or a reconnect converges by construction instead of by the careful
ordering `createAutosave` needs today.

### Data

- Client: per date, a `Y.Doc` with one `Y.Text("body")`, persisted by
  `y-indexeddb` and bound to CodeMirror by `y-codemirror.next`.
- Server: per date, a Durable Object (`y-partyserver`'s `YServer`) that stores
  the encoded document state in its own storage.
- Read model: `entries(date, body, updated_at)` in D1, written by the Durable
  Object's `onSave` with the plain text, deleted when the text is empty.
  Search, the calendar dots and D1 Time Travel keep working on it unchanged.

### Library

| Library         | Runtime, gzip -9 (measured)                   | CodeMirror binding                    | Cloudflare server            | Notes                                             |
| --------------- | --------------------------------------------- | ------------------------------------- | ---------------------------- | ------------------------------------------------- |
| Yjs 13.6.33     | 63 KB (`yjs.mjs`, unminified, without `lib0`) | `y-codemirror.next`                   | `y-partyserver`              | Most mature; every piece exists                   |
| Loro 1.21.0     | 987 KB (wasm)                                 | `loro-codemirror` 0.3                 | `loro-websocket` 0.6         | Fugue core, built-in version control; glue is 0.x |
| Automerge 3.5.0 | 1.14 MB (wasm)                                | `@automerge/automerge-codemirror` 0.4 | `automerge-repo` sync server | History-first design                              |

Yjs, because every piece exists and it costs a fifteenth of the others on a
phone. Loro's advantages, non-interleaving and branches, matter for several
authors, not for one. For comparison, the tidy formatter's wasm is 143 KB
gzipped.

### Pitfalls to design for

- Never create the body on a client. If a device inserts the D1 body into a
  fresh `Y.Text` while the Durable Object seeds the same body, the merge keeps
  both copies and the text appears twice. Only the Durable Object seeds, once,
  from D1, in `onLoad`.
- The editor's `value` prop replaces the whole document
  (`MarkdownEditor.tsx`); with a binding the editor reads the `Y.Text` instead.
  Formatting already dispatches `minimalChange`, which a CRDT merges well.
- Undo moves from CodeMirror's history to Yjs's `UndoManager`, which the
  binding wires up.
- The future-date rule moves to the Durable Object's connection check, since
  no server function sees the edits any more.
- Offline opening also needs a service worker for the app shell and "today"
  computed on the client in `Asia/Tokyo`; without them, live sync still fixes
  the stale tab.
- Unverified: that Cloudflare Access passes the WebSocket upgrade with its
  cookie.

### What it removes

`autosave.ts`, `draft.ts`, the restore dialog, `saveEntryBody` and the
route's `gcTime: 0` workaround, and with them issue #43.

## Open questions

- Whether Reylo's generated `run` returns `RETURNING` rows from `update` and
  `insert` statements, or whether the code has to read `meta.changes`.
- Whether the conflict check should also run when the page becomes visible
  again, so a stale tab learns about the other device's text before the user
  types into it. Re-fetching on `visibilitychange` would make most conflicts
  disappear before they happen.
