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

## Open questions

- Whether Reylo's generated `run` returns `RETURNING` rows from `update` and
  `insert` statements, or whether the code has to read `meta.changes`.
- Whether the conflict check should also run when the page becomes visible
  again, so a stale tab learns about the other device's text before the user
  types into it. Re-fetching on `visibilitychange` would make most conflicts
  disappear before they happen.
