# A from-scratch design for writing and syncing entries

Written 2026-12-21. This ignores the current implementation and asks what the
best design is for Uta's job: one person keeping a diary for decades, from a
Mac and an iPhone, sometimes without a network. Background research is in
[edit-conflicts.md](edit-conflicts.md).

## Requirements

1. No keystroke is ever lost, whatever the network, the tab or the OS does.
2. Writing works offline, and opening the app does not need the network.
3. A device that has been idle or offline catches up without the user doing
   anything, and an open tab shows edits made on the other device.
4. The user is asked to choose only when the two devices changed the same words.
   Edits to different sentences merge silently.
5. Every past version of an entry can be recovered.
6. The diary outlives the app: it can always be exported as plain Markdown
   files, without the app's code.
7. No decision depends on comparing device and server clocks.

## Decision

Model each entry as a history of plain-text snapshots, like Git commits:
content-addressed revisions with parent pointers. Each device keeps the whole
diary locally and edits a working copy. Devices exchange revisions through an
append-only log on the server. When two revisions diverge, a character-level
three-way merge joins them; only overlapping edits are shown to the user.

The case for this shape over a CRDT, for this app:

- One author never types on two devices at the same instant. Divergence comes
  from a device being offline or a tab left open, and it is rare. Character
  CRDTs are built for simultaneous typing, and Uta would pay for that in
  every stored byte without using it.
- Snapshots are plain text. History, export and debugging need no library to
  decode them (requirements 5 and 6).
- When both devices really did rewrite the same words, no algorithm can know
  which wording is meant. A CRDT would merge both silently; this design asks.

## Data

```ts
type EntryDate = string & { readonly brand: "EntryDate" }; // YYYY-MM-DD, never future
type RevisionId = string & { readonly brand: "RevisionId" }; // hex SHA-256

interface Revision {
  id: RevisionId; // sha256(date, sorted parents, body)
  date: EntryDate;
  parents: Array<RevisionId>; // [] first save, [p] edit, [p, q] merge (sorted)
  body: string; // the whole entry; "" means the entry is empty
  committedAt: string; // informational only (requirement 7)
}

// Per device, per date, persisted on every keystroke.
interface WorkingCopy {
  date: EntryDate;
  base: RevisionId | null; // the revision this text was edited from
  text: string;
}
```

Heads of an entry are its revisions that no other revision names as a parent.
Normally there is one. Two heads mean two devices committed without seeing each
other.

Because a revision's id is the hash of its content, storing one twice is a
no-op, and two devices that make the same merge produce the same id. Every
step below can be retried or run on both devices and still converge.

## On the device

- Storage: IndexedDB holds the working copies, every head, and recent
  revisions (history older than about a month is fetched on demand). The whole
  diary's text is small: 3,650 entries of about 2 KB is 7 MB (estimate).
- Typing: each keystroke writes the working copy. Nothing waits on the network.
- Commit: when the page is hidden, after about 30 s without typing, or when
  another date is opened, a working copy whose text differs from its base
  becomes a revision with `parents = [base]`, goes into the local store and
  the outbox, and becomes the new base. Committing at pauses rather than per
  keystroke keeps history readable and small.
- Views: the calendar dots and search read the local entries, so both work
  offline and answer instantly; scanning 7 MB of text is fast. "Today" is
  computed on the device in `Asia/Tokyo`.
- App shell: a service worker caches the app, so it opens without a network.

## Sync

The server keeps, per user, an append-only log: each accepted revision gets
the next sequence number.

- Push: the device sends outbox revisions. The server stores each one keyed by
  id, ignoring ids it already has, and appends new ones to the log. The device
  clears a revision from the outbox once the server confirms its id.
- Pull: the device asks for log entries after the last sequence number it
  saw, and stores them.
- Live: a WebSocket tells connected devices that the log grew, so an open tab
  pulls within a second. Without the socket, pulling on focus and on reconnect
  is enough.

There is no "save" request that can half succeed: a revision is either in the
log or still in the outbox, and resending is harmless.

## Merge

After each pull, every date whose heads or base changed is reconciled:

| Situation                                                   | Action                                                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Working copy unchanged, one new head descends from its base | Fast-forward: the text becomes the head's body; the editor applies the minimal change so the cursor stays                                      |
| Working copy has uncommitted edits, a new head arrived      | Three-way merge (base = working copy's base, ours = working text, theirs = head); on success the text becomes the result and the base the head |
| Two heads                                                   | Three-way merge with their lowest common ancestor as base; on success commit a merge revision with both as parents                             |
| A merge reports overlapping edits                           | Keep the local text, show both versions side by side, and commit the user's resolution as a merge revision                                     |

The merge is diff3 over grapheme clusters (`Intl.Segmenter`), not lines.
Japanese paragraphs are single lines, so a line merge would report a conflict
whenever both devices touched one paragraph. Prototyped with `node-diff3`
4.0.0 on Node 26:

| Concurrent edits                    | Line diff3 | Grapheme diff3 |
| ----------------------------------- | ---------- | -------------- |
| Same paragraph, different sentences | conflict   | merged         |
| Different paragraphs                | merged     | merged         |
| Same words rewritten differently    | conflict   | conflict       |
| Same edit on both devices           | merged     | merged         |

Swapping ours and theirs gave the same text in every merged case, so two
devices merging the same heads produce the same revision id. A 6,000-character
entry with edits at both ends merged in about 13 ms (measured, 20 runs).

## Server

One Durable Object per user, with SQLite storage:

```sql
create table revisions (
  id text primary key,
  date text not null,
  parents text not null, -- JSON array of ids, sorted
  body text not null,
  committed_at text not null,
  seq integer not null unique
) strict;
```

It accepts pushes, serves pulls by `seq`, and holds the WebSockets. It checks
each revision at the boundary: the id matches the hash of its content, the
date is not in the future in `Asia/Tokyo`, the parents exist. It never merges
or edits text.

A daily job writes each entry's head to object storage as `YYYY/MM/DD.md`,
plus the revision log as JSON lines (requirement 6). Access stays behind
Cloudflare Access.

## Invariants to test

Written as property tests over random histories of edits, commits, pushes,
pulls, duplicated and reordered deliveries, and devices going offline:

- Convergence: once every device has pulled everything, all devices show the
  same text for every date, or the same pair of conflicting heads.
- No loss: every committed revision is reachable from a head, and every
  keystroke is in a working copy or a revision.
- Idempotence: delivering any push or pull twice changes nothing.
- No silent overwrite: a head is replaced only by a revision that has it as an
  ancestor.

## Alternatives considered

| Design                                                  | Why not here                                                                                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loro document per diary or per entry                    | Merges without ever asking, with history built in. Costs a 987 KB gzipped wasm (measured) and stores the diary in a binary format that needs Loro to read |
| Yjs with live sync                                      | 63 KB, mature, but history needs extra work and the stored form is again a CRDT encoding                                                                  |
| Character IDs with server reconciliation (Weidner 2025) | Needs the server for every edit; offline editing becomes long reconciliation                                                                              |
| Server as source of truth with a version check          | Fixes lost updates but not offline writing, and turns every divergence into a dialog                                                                      |

If Uta ever gains a second author typing at the same time, switch to Loro:
its Fugue core keeps simultaneous insertions from interleaving, and its
version control can replace the revision graph.

## Risks and open questions

- A grapheme-level merge can join edits that sit next to each other into odd
  text without reporting a conflict. Showing "merged with your other device"
  after an automatic merge, with a link to the diff, would make it visible.
- History size: commits at pauses should give a few revisions a day; storing
  bodies as deltas against their parent would cut storage if that grows.
- The 30 s idle commit and the one-month local history window are guesses to
  tune.
