# Saving

How text gets from the editor to the database without being lost. The requirements are S1 to S7
and D1 to D7 in [requirements.md](../requirements.md).

## The server

Each save has a new `version`, a UUID that the device makes, and `replaces`: every version that
its text is known to build on. One SQL statement in `saveEntry` stores the save only if the date
was never saved, if the stored version is in `replaces`, or if it is this same save again. If no
row changed, the save is refused, and the answer holds the server's entry.

- Keep the check and the write in one statement. Then two saves cannot pass each other, and no
  clock is involved.
- A blank body is stored as an empty one, and the row stays. If the row went away, a stale page
  could save the deleted text as a new entry. The calendar and the search skip empty bodies.
- The Worker computes today and refuses a later date.

## The entry on the device

`src/entries/entry.ts` holds one open date. These rules keep its text safe. Each one has a test
that fails without it:

1. The draft is written on every change. It is written again with the new version in `replaces`
   before that save is sent. A crash then cannot turn the device's own save into a conflict.
2. Sending the same body again reuses its version and its `replaces`.
3. Only the answer to the newest save counts. The text is saved when that save is confirmed and
   the body is still the one that it sent.
4. After a confirmation, `replaces` starts again at the confirmed version.
5. The draft is deleted once its text is saved, but not while another save that it names may
   still be on the way. Such a save holds text that the user has undone since.
6. A refusal of the newest save is a conflict, unless the server holds the same text as this
   device, or the text that the device loaded. A second tab can store either one again under a
   new version.

Three more things are easy to break:

- During a Japanese conversion no save starts, and nothing from the server changes what the page
  shows. The draft is still written. Leaving the page saves in any case.
- The answer to a refresh is dropped if the user typed or a save started after the request.
- If a draft existed before the load and is gone after it, another tab saved it meanwhile. The
  answer may be older than that save, so the date is loaded again. For the same reason,
  `index.html` asks for nothing early while the device holds any draft.

`src/session.ts` keeps the entry of the address open. It saves when the page is hidden and
refreshes when the page comes back to the front.

## Drafts

- A draft is `{ format, body, replaces }` in `localStorage`, under `uta:draft:` and the date.
  Never change what format 1 means. For a new one, add a number and keep reading the old one [D7].
  A draft of an unknown format is neither read, overwritten nor deleted.
- There is one draft for each date, not one for each tab. Typing replaces it in any case.
  Otherwise a tab changes or deletes a draft only if it holds that tab's own body.
- `kept` in the state says whether a reload would lose no text. It is `false` for unsaved text
  that the storage did not take. If the user leaves such a date, the page itself sends the text
  again until it arrives.

## Leftovers and the lock

`src/entries/leftovers.ts` saves the drafts of dates that are not open, and names those that are a
conflict. The choice stays with the user, who has to open the date.

An editor holds a shared Web Lock for its date. Leftovers take the lock exclusively, and only if
it is free. Without the lock, the editor would not know the version that another tab saved for
it, and would come into conflict with its own text.

- A closed editor keeps the lock until its last save is answered, for at most 10 seconds.
- An editor waits for the lock for at most 3 seconds, because a tab that iOS suspended can hold
  it. Going on without it risks an unneeded conflict, not lost text.
- Two editors can have the same date open. The server's check keeps their saves apart.

## What the property test covers

`tests/entries/saving.property.test.ts` plays random steps: typing, undo, conversion, closing,
crashes, late or lost requests and replies, and choices in a conflict. The server is the Worker's
own SQL on Node's SQLite. After every step the test checks three things:

- No typed text is gone, unless the user replaced it or gave it up.
- The server replaced a body only with text that builds on it, or that the user chose over it.
- One device that has each date open in one tab at most never gets a conflict.

In the end, when the network works again, everything is saved and no draft is left.

It has three setups with 120 runs each. After a change to the rules above, run more. 2,000 runs
each take about 2 minutes:

```sh
UTA_RUNS=2000 vp test run --project unit saving.property
```

The test accepts one loss: when two tabs of a device have the same date open, only the text typed
last is sure to survive [D5]. It does not cover storage that fails, a browser without Web Locks,
or a real browser. `tests/entries/entry.test.ts` and `tests/browser/` have examples for these.
