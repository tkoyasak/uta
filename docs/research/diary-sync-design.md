# A from-scratch design for writing and syncing entries

Written 2026-12-21, revised the same day after an adversarial review (see
[Review](#review)). This ignores the current implementation and asks what the
best design is for Uta's job: one person keeping a diary for decades, from a
Mac and an iPhone, sometimes without a network. Background research is in
[edit-conflicts.md](edit-conflicts.md).

## Requirements

1. No keystroke is ever lost, whatever the network, the tab or the OS does.
2. Writing works offline, and opening the app does not need the network.
3. A device that has been idle or offline catches up without the user doing
   anything, and an open tab shows edits made on the other device.
4. The user is asked to choose only when both devices changed the same
   sentence. Edits to different sentences, including neighbouring ones, merge
   silently, and a merge never produces text that neither device wrote.
5. Every past version of an entry can be recovered.
6. The diary outlives the app: it can always be exported as plain Markdown
   files, without the app's code.
7. No decision depends on comparing device and server clocks.
8. A day whose body is empty or only whitespace has no entry: no calendar dot,
   no search hit, no exported file.

## Decision

Model each entry as a linear history of plain-text snapshots. The server
orders them: it accepts a revision only if it was built on the entry's current
head. Each device keeps the whole diary locally, edits a working copy, and when
the server has moved on, merges its own text onto the new head before sending
again. The merge works on sentences and asks only when both sides changed the
same sentence.

The case for snapshots over a CRDT, for this app:

- One author never types on two devices at the same instant. Divergence comes
  from a device being offline or a tab left open, and it is rare. Character
  CRDTs are built for simultaneous typing, and Uta would pay for that in
  every stored byte without using it.
- Snapshots are plain text. History, export and debugging need no library to
  decode them (requirements 5 and 6).
- When both devices really did rewrite the same sentence, no algorithm can
  know which wording is meant. A CRDT would merge both silently; this design
  asks.

The case for a linear history over a graph where any device may merge: only
one device ever reconciles a given divergence, the one whose send was refused,
so two devices can never resolve the same conflict differently, and there is
always exactly one common ancestor.

## Data

```ts
type EntryDate = string & { readonly brand: "EntryDate" }; // YYYY-MM-DD, never future
type RevisionId = string & { readonly brand: "RevisionId" }; // hex SHA-256

interface Revision {
  id: RevisionId; // sha256(date, parent, body)
  date: EntryDate;
  parent: RevisionId | null; // the head this was built on; null for the first
  body: string; // the whole entry; whitespace only means no entry
  committedAt: string; // informational only (requirement 7)
}

// Per device, per date, persisted on every keystroke.
interface WorkingCopy {
  date: EntryDate;
  base: RevisionId | null; // the server head this text was edited from
  text: string;
  pending: Revision | null; // committed here, not yet accepted by the server
}
```

The body of `base: null` is `""`. Because a revision's id is the hash of its
content, sending one twice is a no-op.

## On the device

- Storage: IndexedDB holds the working copies, every head, and recent
  revisions (history older than about a month is fetched on demand). The whole
  diary's text is small: 3,650 entries of about 2 KB is 7 MB (estimate).
- Typing: each keystroke writes the working copy. Nothing waits on the network.
- Commit: when the page is hidden, after about 30 s without typing, or when
  another date is opened, a working copy whose text differs from its base's
  body becomes the pending revision, with `parent = base`. A newer commit
  replaces an unsent pending revision, so there is at most one per date.
  Opening a date and typing nothing commits nothing.
- Views: the calendar dots and search read the local entries whose text is not
  whitespace only, so both work offline and answer instantly. "Today" is
  computed on the device in `Asia/Tokyo`.
- App shell: a service worker caches the app, so it opens without a network.

## Sync

The server keeps, per user, each entry's head and an append-only log of
accepted revisions, each with the next sequence number.

- Push: the device sends its pending revision. The server answers:
  - accepted, if it already has that id, or if the revision's parent is the
    entry's current head (then it appends it and moves the head);
  - stale, otherwise.
    On accepted, the pending revision becomes the base. On stale, the device
    pulls, reconciles, and pushes the result.
- Pull: the device asks for log entries after the last sequence number it saw.
- Live: a WebSocket tells connected devices that the log grew, so an open tab
  pulls within a second. Without the socket, pulling on focus and on reconnect
  is enough.

There is no request that can half succeed: a revision is either in the log or
still pending, and resending is harmless.

## Reconciliation

One rule, run for a date whenever the pulled head differs from the working
copy's base. The new head always descends from the base, because the server
accepts only revisions built on its head.

1. The text equals the base's body: fast-forward. The text becomes the head's
   body; the editor applies the minimal change so the cursor stays.
2. The base is `null` (both devices wrote the first text of the day): the text
   becomes the head's body, a blank line, then this device's text. If the
   head's body is whitespace only, the text stays as it is; if both are equal,
   it becomes the head's body.
3. Otherwise: merge with base = the base's body, ours = the text, theirs = the
   head's body. On success the text becomes the result.
4. If the merge reports a conflict, the text stays as typed and the editor
   shows the head's version beside it. Until the user chooses, the date
   neither commits nor reconciles: typing still goes into the working copy,
   and heads pulled meanwhile wait, so the comparison never changes under the
   user's eyes. The choice becomes the text, with the compared head as its
   base, and the rule then runs again for any head that arrived meanwhile.

In every case the base becomes the head (after a conflict, once the user has
chosen), and a text that differs from it is committed as the new pending
revision.

## Merge

A three-way merge over sentences. A sentence ends after a run of `。！？` or at
a newline, so each line break is its own unit and paragraphs never merge into
one another. Compute each side's edits against the base with an LCS diff
(`node-diff3`'s `diffIndices`), then:

- Two edits conflict when they change an overlapping range of base sentences,
  or insert different text at the same point. An insertion conflicts with a
  change only if it falls strictly inside it.
- Edits that merely touch, such as rewriting one sentence while the other side
  rewrites the next, do not conflict.
- An edit made identically on both sides is applied once.
- Otherwise all edits apply in base order; at the same point an insertion goes
  before a change.

None of `node-diff3`'s own merge functions (`diff3MergeRegions`, `diff3Merge`,
`merge`, `mergeDiff3`, `mergeDigIn`) is used. They differ only in output
format and share one conflict test, which joins touching edits into one
conflict region and so would ask about neighbouring sentences.

Prototyped (Node 26, `node-diff3` 4.0.0, about 30 lines):

| Concurrent edits                                     | Character diff3     | Sentence merge |
| ---------------------------------------------------- | ------------------- | -------------- |
| Same time rewritten: 10:30 → 11:30 and → 10:45       | merged into 11:45   | asks           |
| Same date rewritten: 12月3日 → 12月5日 and → 11月3日 | merged into 11月5日 | asks           |
| Sentence inserted before one the other rewrote       | garbled text        | merged         |
| Neighbouring sentences in one paragraph              | merged              | merged         |
| Punctuation of one sentence, first word of the next  | asks                | merged         |
| One deletes a sentence, the other appends one        | asks                | merged         |
| One deletes a sentence, the other rewrites it        | asks                | asks           |
| Neighbouring paragraphs                              | merged              | merged         |

Over 100,000 random sentence-level edit pairs, swapping ours and theirs never
changed the result.

The prototypes behind every number in this document are in
[diary-sync/](diary-sync/). Install them outside the pnpm workspace with
`vp install -- --ignore-workspace` in that folder, then run `node sentcheck.mjs`
for the cases and the symmetry check, `node linsim.mjs` for the simulator, and
`node compare/run.mjs` for the library comparison, which also needs git and a
`cargo build --release` in `compare/diffy`.

### Library choice

The merge rule above is our own; a library supplies only the diff of two
sentence lists. Every candidate was run on the same 11 cases (the table above
plus "different sentences inserted at one point" and "the same edit on both
sides"), on 100,000 random merges over a pool of repeated sentences, and on
entries of 2,000 units where both sides rewrote every sentence and every other
unit is a newline. Sizes are the one imported function, bundled with esbuild,
minified and gzipped.

| Library, with our merge rule       | Cases | Asks (random) | Size (gzip) | 2,000 units rewritten |
| ---------------------------------- | ----- | ------------- | ----------- | --------------------- |
| `node-diff3` 4.0.0 `diffIndices`   | 11/11 | 24.8%         | 0.9 KB      | 1.4 ms                |
| `diff` (jsdiff) 9.0.0 `diffArrays` | 11/11 | 24.8%         | 1.3 KB      | 1,284 ms              |
| `fast-myers-diff` 3.2.0            | 11/11 | 23.7%         | 1.9 KB      | 121 ms                |
| `@jest/diff-sequences` 30.5.0      | 11/11 | 23.9%         | 2.2 KB      | 96 ms                 |
| `fast-array-diff` 1.1.0            | 11/11 | 21.9%         | 1.6 KB      | 14,508 ms             |

All five return diffs of the same, minimal length. They differ only in which
of several equally short alignments they pick when a sentence repeats, which
changed the merge in 9–16% of the random merges; over 20,000 merges of
entries without repeated sentences, all five gave identical results. Only the
refused device merges, so devices need not run the same version, but the
library should be pinned so that which merges ask does not change silently.
`node-diff3` is kept: it is the smallest and is two orders of magnitude faster
on long rewritten entries, because its Hunt–Szymanski LCS sets aside units
that occur often, such as newlines.

Libraries that merge on their own were fed the same sentence units:

| Library                                                                                                      | Cases | Why not                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | ----- | -------------------------------------------------------------------------------------------------- |
| `node-diff3` `diff3Merge`, `diff3` 0.0.4 (used by isomorphic-git), Rust `diffy` 0.5.2, `git merge-file` 2.54 | 7/11  | Edits that touch conflict, so neighbouring sentences ask; about 62% of random merges ask           |
| `three-way-merge` 0.1.0                                                                                      | 4/11  | Asks when both sides made the same edit; 6,119 of 100,000 results change when ours and theirs swap |
| `diff-match-patch` 1.0.5, applying theirs' patch to ours by character                                        | 5/11  | Never asks about 10:30 → 11:45; 1,536 of 20,000 results contain a sentence nobody wrote            |
| `@sanity/diff-match-patch` 3.2.1                                                                             | —     | Threw "Failed to determine byte offset" on 10,375 of 20,000 Japanese inputs                        |

A simulator of the whole design (two devices, random typing, commits, pushes,
pulls, going offline, and duplicated or late deliveries; 2,000 runs of 300
steps) ended with both devices and the server on the same text in every run,
with a linear history, 30,330 accepted revisions and 69 conflicts asked.

## Server

One Durable Object per user, with SQLite storage:

```sql
create table revisions (
  id text primary key,
  date text not null,
  parent text, -- null for an entry's first revision
  body text not null,
  committed_at text not null,
  seq integer not null unique
) strict;

create table heads (
  date text primary key,
  head text not null references revisions (id)
) strict;
```

A Durable Object handles one request at a time, so the head comparison and
the append need no further locking. It checks each revision at the boundary:
the id matches the hash of its content, the date is not in the future in
`Asia/Tokyo`. It never merges or edits text.

A daily job writes each entry whose head is not whitespace only to object
storage as `YYYY/MM/DD.md`, removes files of entries that became empty, and
writes the revision log as JSON lines (requirement 6). Access stays behind
Cloudflare Access.

## Invariants to test

Written as property tests over random histories of edits, commits, pushes,
pulls, duplicated and reordered deliveries, and devices going offline:

- Convergence: once every device has pulled and pushed everything and every
  conflict is answered, all devices show the head's text for every date.
- Linearity: every accepted revision's parent is the head it replaced.
- No loss: every keystroke is in a working copy, a pending revision or an
  accepted revision.
- Idempotence: delivering any push or pull twice changes nothing.
- No invented text: every sentence of a merge result appears in the base,
  ours or theirs.

## Moving from the current app

Uta has one user, so it switches in one step, with no period where both
designs run.

- A migration turns each row of `entries` whose body is not whitespace only
  into the date's first revision: `parent` null, the row's body, `updated_at`
  as `committed_at`, and the id hashed as for any revision. Its `heads` row
  points at it. Rows with a whitespace-only body are dropped (requirement 8).
- The same change removes the save endpoint, `createAutosave`, the
  `localStorage` draft and its restore dialog.
- Text typed before the switch but never saved is kept (requirement 1). On
  its first start the new client reads each `uta:draft:<date>` key. A draft
  whose body differs from that date's head becomes the working copy, with the
  head as base, so it commits and syncs like any edit; then the key is
  deleted. A tab of the old app left open keeps writing its draft after its
  saves start failing, and the next load picks it up the same way.

## Alternatives considered

| Design                                                  | Why not here                                                                                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loro document per diary or per entry                    | Merges without ever asking, with history built in. Costs a 987 KB gzipped wasm (measured) and stores the diary in a binary format that needs Loro to read |
| Yjs with live sync                                      | 63 KB, mature, but history needs extra work and the stored form is again a CRDT encoding                                                                  |
| Character IDs with server reconciliation (Weidner 2025) | Needs the server for every edit; offline editing becomes long reconciliation                                                                              |
| Server as source of truth with a version check          | Fixes lost updates but not offline writing, and turns every divergence into a dialog                                                                      |
| Revision graph where any device merges                  | Two devices can resolve one conflict differently; needs a rule for several common ancestors (see Review)                                                  |

If Uta ever gains a second author typing at the same time, switch to Loro:
its Fugue core keeps simultaneous insertions from interleaving, and its
version control can replace the revision history.

## Risks and open questions

- Text without `。！？` or line breaks, such as English prose in one paragraph,
  is one long sentence, so any two edits in it ask. Accepted: the diary is
  almost all Japanese. If that changes, ending sentences at `.!?` followed by
  a space would help.
- Merging two fully rewritten versions took 0.18 s at 6,000 characters and
  12 s at 50,000 with character units (measured in the review). With sentence
  units and `node-diff3`, 2,000 units rewritten on both sides take 1.4 ms (see
  Library choice).
- A sentence that ends inside brackets, as in （今日は休み。）明日は仕事。, splits
  after the full stop, so the closing bracket starts the next sentence. If one
  side rewrites that next sentence, the bracket can be lost or doubled.
  Ending a sentence after any closing brackets that follow `。！？`
  (`」』）】〕”`) fixes it; left as is for now.
- History size: commits at pauses should give a few revisions a day; storing
  bodies as deltas against their parent would cut storage if that grows.
- The 30 s idle commit and the one-month local history window are guesses.
  Keep them and tune from the revisions per day once the design is in use;
  keystrokes reach the device's storage at once whatever the value, so tuning
  trades only history size against how soon the other device sees the text.

## Review

Three models (Opus, Sonnet, Haiku) reviewed the first version adversarially,
each in its own worktree, proving every finding with a prototype; every
finding below was rerun before it was kept. The first version used a revision
graph where any device could merge, and a character-level `diff3Merge`.

| Finding                                                                         | Cause                                     | Resolution                                       |
| ------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Rewrites of the same word merged silently into values neither device wrote      | Characters do not know words              | Sentence units                                   |
| Edits to neighbouring sentences asked                                           | `diff3Merge` joins touching edits         | Own conflict rule: only overlapping edits ask    |
| Both devices' first save of a day always asked                                  | No common ancestor                        | First-save rule: join as paragraphs              |
| Two resolutions of one conflict gave two common ancestors and diverging results | Any device could merge                    | Linear history ordered by the server             |
| Two rows of the merge table could apply, with results depending on order        | A new head need not descend from the base | Linear history makes it always descend; one rule |
| Empty bodies and opening a date without typing were unspecified                 | Not designed                              | Requirement 8 and the commit rule                |
