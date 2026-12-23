# Content model

Terms are defined in [glossary.md](glossary.md).

## Entry

- At most one entry per entry date; the date is the primary key.
- The body is stored verbatim and never rendered.

## Dates

- "Today" is computed by the Worker in the fixed time zone `Asia/Tokyo`,
  regardless of where the device is. The page shows the device's own reading of it
  until stage 3 of [the plan](../plan.md).
- There is no day-boundary offset: midnight in `Asia/Tokyo` starts a new day.
  To file a late-night entry under the previous day, pick that day in the
  calendar.
- Future dates are invalid: they cannot be opened, picked or saved.
- The entry date is chosen by the user (calendar); it defaults to today.

## Saving

The rules are S1–S6, D1–D6, K1 and K2 in [requirements.md](../requirements.md). What the
code does not show by itself:

- `Diary.sync` must not `await` anything. An `await` between its read and its write
  would let another save run in between and be overwritten.
- An emptied date loses its row in `entries` but keeps its Yjs document in `documents`.
  Without it, a stale tab would bring the deleted text back.
- Edits can be sent any number of times. Text typed before the body was loaded cannot:
  each device that adds it to the end makes a new edit. So only the tab that holds the
  text's Web Lock may add it, and the result replaces the text in one storage write
  before it is sent.
- The device does not merge the server's text into a document that has unsent edits. It
  sends the edits first. Merged on the device, they would no longer look made apart to
  the server, and K2 would not be met. The exception is text that several closed tabs
  left for one date: the next tab merges it on the device, so that all of it can be
  shown without a connection.
- If the storage fills up while an addition becomes edits, the old copy of the addition
  stays on the device. If the tab then dies before the reply, the text can be in the
  entry twice. Removing the copy first could lose it instead.
- A tab gives its locks up when it is hidden, because a suspended tab would keep its
  unsent text from every other tab.
- Tables change by adding an item to `UPGRADES` in `worker/tables.ts`. Never change an
  item that was deployed: the Durable Object runs only the ones it has not run yet.
- The format of unsent text on the device has a version. Add a version instead of
  changing one, and keep reading the old ones.
