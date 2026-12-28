# Saving

How text gets from the editor to the database without being lost. The requirements are S1 to S7
and D1 to D7 in [requirements.md](../requirements.md).

## The server

Each save has a new `version`, a UUID that the device makes, and `replaces`: every version that
its text is known to build on. One SQL statement in `saveEntry` stores the save only if the date
was never saved, if the stored version is in `replaces`, or if it is this same save again. If no
row changed, the save is refused, and the answer holds the server's entry.

The row also names the last 1,000 versions that were stored before its own, in `earlier`. It keeps no
earlier text. With it, a refusal can say `builtUpon`: the refused save had arrived before, and other
text has replaced it since. That happens when the reply was lost and the user went on writing on
another device.

- Keep the check and the write in one statement. Then two saves cannot pass each other, and no
  clock is involved.
- A blank body is stored as an empty one, and the row stays. If the row went away, a stale page
  could save the deleted text as a new entry. The calendar and the search skip empty bodies.
- The Worker computes today and refuses a later date.
- The Worker refuses a body over 1,000,000 bytes of UTF-8 with 413, below the 2 MB that D1 stores in
  a row. The page does not know this limit. It tries again as after any failure, says after 30
  seconds that the text is not saved, and keeps the draft. Once the text is short enough, the next
  try stores it.

## The entry on the device

`src/web/entries/entry.ts` holds one open date, and `saved.ts` says when its text has reached the
server. These rules keep its text safe. Each one has a test that fails without it:

1. The draft is written on every change. It is written again with the new version in `replaces`
   before that save is sent. A crash then cannot turn the device's own save into a conflict. If the
   storage does not take the new draft, the old one goes, or it would come back as the newest text.
2. Sending the same body again reuses its version and its `replaces`, also after a restart. The
   draft names that version in `sent`.
3. Only the answer to the newest save counts. The text is saved when that save is confirmed and
   the body is still the one that it sent.
4. After a confirmation, `replaces` starts again at the confirmed version.
5. The draft is deleted once its text is saved, but not while another save that it names may
   still be on the way. Such a save holds text that the user has undone since.
6. A refusal of the newest save is a conflict, except in three cases. The server holds the same text
   as this device, or the text that the device loaded: a second tab can store either one again under
   a new version. Or the save was built upon, and nothing was typed since: then the page shows the
   server's text.
7. When the user keeps their own text in a conflict, `replaces` grows by the server's version and
   keeps the others. An older save of this device may still be on the way.

Three more things are easy to break:

- During a Japanese conversion no save starts, and nothing from the server changes what the page
  shows. The draft is still written. Leaving the page saves in any case.
- The answer to a load is dropped if the user typed, a save started or the page came back again after
  the request.
- If a draft existed before the load and is gone after it, another tab saved it meanwhile. The
  answer may be older than that save, so the date is loaded again. For the same reason,
  `index.html` asks for nothing early while the device holds any draft.

`src/web/session/session.ts` keeps the entry of the address open. It saves when the page is hidden.
When the page comes back, or its window gets the focus from another one, the entry refreshes as soon
as nothing is unsaved.

## Drafts

- A draft is `{ format, body, replaces, sent? }` in `localStorage`, under `uta:draft:` and the date.
  Never change what format 1 means. For a new one, add a number and keep reading the old one [D7].
  A draft of an unknown format is neither read, overwritten nor deleted.
- There is one draft for each date, not one for each tab. Typing replaces it in any case.
  Otherwise a tab changes or deletes a draft only if it holds that tab's own body.
- `kept()` says whether a reload would lose no text. It is `false` for unsaved text that the storage
  did not take. If the user leaves such a date, the page itself sends the text again until it
  arrives.

## Leftovers and the lock

`src/web/entries/leftovers.ts` saves the drafts of dates that are not open, and names those that are
a conflict. The choice stays with the user, who has to open the date.

An editor holds a shared Web Lock for its date. Leftovers take the lock exclusively, and only if
it is free. Without the lock, the editor would not know the version that another tab saved for
it, and would come into conflict with its own text.

- A lock that the browser refuses counts as one that is taken: the date is tried again later.
- A closed editor keeps the lock until its last save is answered, for at most 10 seconds. That save
  outlives the tab.
- An editor waits for the lock for at most 3 seconds, because a tab that iOS suspended can hold
  it. Going on without it risks an unneeded conflict, not lost text.
- Two editors can have the same date open. The server's check keeps their saves apart.

## Known limits

- If the device's storage does not work, text can be lost: when the page closes before it was saved, or
  when the user leaves a date that has a conflict. No message says so in the second case.
- Safari may delete a draft after about a week without a visit.
- If a leftover cannot be saved, no message says so. Only a conflict is named.
- Browsers can cut off a save of more than 60 KiB when its page closes. The draft stays.
- `replaces` has no bound. With one, a long time without a connection would end in text that never
  saves. Without one, D1 refuses a save only after days of typing.
- If a reply was lost, the tab was closed and another device went on, the page shows the older text for
  a moment when it opens. Typing in that moment raises an unneeded conflict, and so does sending a
  save again after more than 1,000 newer ones.

## What the property test covers

`tests/entries/saving.property.test.ts` plays random steps: typing, undo, conversion, closing,
crashes, tabs that freeze, late or lost requests and replies, and choices in a conflict. The server
is the Worker's own SQL on Node's SQLite. After every step the test checks:

- No typed text is gone, unless the user replaced it or gave it up.
- The server replaced a body only with text that builds on it, or that the user chose over it.
- One device that has each date open in one tab at most never gets a conflict.
- With two devices, no text that had arrived raises a conflict.
- Two devices used in turn never get a conflict, and each shows the other's text on its return.

In the end, when the network works again, everything is saved and no draft is left.

It has five setups with 120 runs each. After a change to the rules above, run more. 2,000 runs
each take about 3 minutes in all:

```sh
UTA_RUNS=2000 vp test run --project unit saving.property
```

The test accepts one loss: when two tabs of a device have the same date open, only the text typed
last is sure to survive [D5]. It does not cover storage that fails or a real browser.
`tests/entries/entry.test.ts` and `tests/browser/` have examples for these.
