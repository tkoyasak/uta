# UI

Mobile-first (iPhone Safari / home-screen web app), also used on a Mac browser.

## Routes

- `/` → redirect to today's entry page (`Asia/Tokyo`, by the device's clock).
- `/$date` (`YYYY-MM-DD`) → the entry page for that date. Malformed or future
  dates redirect to today.

## Entry page

- At the top, the date as a display-only `###### YYYY-MM-DD Day` heading (not
  part of the stored body), with the search button and the calendar button at the
  right of the same row.
- Below it, a full-height editor showing the raw body with Markdown syntax
  highlighting only: headings and strong bold, emphasis italic; syntax marks,
  URLs and quotes muted. No rendering, preview, lint or completion. The
  keyboard's autocorrect, autocapitalize and spellcheck stay on.
- Mod-s (Cmd-S on Mac), anywhere on the page, formats the body with tidy's Markdown formatter, built to wasm in
  `packages/tidy-markdown` and fetched when the editor mounts. It is an ordinary edit: undoable, and saved like typing. The palette's "Format entry" command does the same, for iPhone, which
  has no such shortcut.
- No save button and no saving indicator. The body is a Yjs document
  (`openReplica` in `src/entities/entries/replica.ts`): each keystroke is
  stored in the device's IndexedDB at once and synced to the server over
  `/sync/<date>` whenever it is reachable. Other tabs and devices show the
  edits live. A date with edits the server has not stored sends its text as a
  device version before each connection. At each start and each return of
  the network, the entry page sends every such date, open or not
  (`syncDevice`). See [diary-sync-design.md](../research/diary-sync-design.md).
- Drafts that the old autosave left in `uta:draft:<date>` keys are appended to
  their dates after a blank line once the server's text arrives
  (`pickUpDrafts` in `src/entities/entries/replica.ts`). The key is deleted as
  soon as the draft is in the document, and the date's unstored mark carries
  it to the server. A draft equal to the body or blank adds nothing. A key
  that does not parse or names an invalid date stays.
- The editor is read-only until it may take input (`isEditable` in
  `src/features/editor/opening.ts`): at once for a date the device has a copy
  of, otherwise once the server's text has arrived. When the server cannot be
  reached, a date missing from the device's index opens empty.
- Undo is Yjs's `UndoManager`, so it undoes only this tab's own edits.
- When Access refuses the app's requests, a notice under the heading says
  the edits stay on the device and offers "Log in again", which reloads the
  page through the Access login (`SessionNotice`, `probeSession` in
  `src/entities/entries/session.ts`). A failed request is told apart from a
  missing network by a probe with `redirect: "manual"`.

## Calendar popup

- Opened by the calendar button; a bottom sheet on small touch screens.
  `en-US`, short weekday and month names, weeks start on Sunday.
- Days with an entry show a dot. The dots come from the device
  (`markedDates` in `src/entities/entries/device.ts`): the index of entry
  dates fetched from D1 at each start, changed by the dates this device wrote
  but the server has not stored yet. The calendar works offline.
- Future days and months after today's are disabled.
- Tapping a day navigates to `/$date`.

## Search palette

- Opened by Mod-k (Cmd-K on Mac) or the search button left of the calendar
  button; a dialog pinned to the top of the screen, so the iPhone keyboard
  does not cover it. The input is 16px or larger so Safari does not zoom.
- A list of commands (`PaletteCommand` in `src/features/palette/palette.ts`:
  `value`, `label`, `keywords`, `run`). The date, "Go to today" and "Go to
  yesterday" rows live in `src/features/palette/CommandPalette.tsx`;
  the entry page passes other rows through its `commands` prop, so the palette
  imports no other feature. ui-sdk's default fuzzy filter narrows them as the user types;
  nothing matching shows "No results".
- "Go to today" and "Go to yesterday". A typed date (`2026-12-03`, `2026/12/3`,
  `20261203`, `12/3`, `12-3`, `1203`; see `parseDateQuery`) adds a first command that
  opens that day. A day without a year is this year's, or last year's when
  this year's is still ahead. Future and impossible days add nothing.
- "Format entry" (also matches `prettify`, `tidy`) formats the entry body exactly like
  Mod-s. The entry page contributes it; it is listed after a typed date and
  before "Go to today".
- Body search: a non-empty trimmed query also lists entries whose body contains
  it, newest first, at most 20, after the other rows. Each row reads
  `YYYY-MM-DD Day  <snippet>`, the snippet being the match with 4 characters
  before it and 40 after (`snippetAround`). A row is one line, cut with … at
  the right edge, so the short lead-in keeps the match on a phone screen.
  Choosing a row opens that date. The rows come from the `search` prop of
  `CommandPalette` (the entry page passes `searchEntryBodies`), loaded through
  ui-sdk's `useAsyncOptions`: requested 200 ms after the last keystroke, a
  newer query aborts the older request, and the previous rows stay until the
  next ones land. Meanwhile a muted "Searching…" line shows under the input
  and "No results" stays hidden. A failed search lists no body rows and shows
  "Search failed" instead. When idle, that line is visually hidden and tells
  screen readers the result count. The match is literal and case sensitive, so
  `%` and `_` mean themselves.
- Choosing a command closes the palette and runs it; closing clears the query.
- Keys are TanStack Hotkeys only; ui-sdk's `shortcut` props are not used.
  While the palette is open its content sits in an exclusive
  `HotkeysProvider` scope, so the editor's page-wide Mod-s is suspended. The
  Mod-k hotkey is registered outside that scope, so it is suspended too and
  cannot close the palette. Escape does: the first press clears a non-empty
  query (ui-sdk Command), the next closes.

## Home-screen install

- A web app manifest in `public/app/` lets the app open full-screen
  from the iPhone home screen. A service worker (`sw/sw.js`) lets it open
  without the network.
