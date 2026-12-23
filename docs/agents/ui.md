# UI

Mobile-first (iPhone Safari), also used on a Mac browser.

The calendar popup and the search palette are not built yet. The sections about them
describe the app before the redesign, and stage 6 of [the plan](../plan.md) brings them
back.

## Routes

- `/` → redirect to today's entry page (`Asia/Tokyo`). The server says which day that is
  and sends its entry in the same answer. After 3 seconds without an answer, the
  device's clock decides.
- `/$date` (`YYYY-MM-DD`) → the entry page for that date. A malformed date
  redirects to today. So does a date that the server refuses because it is later than
  today, unless the device has unsent text for it.

## Entry page

- At the top, the date as a display-only `###### YYYY-MM-DD Day` heading (not
  part of the stored body). Stage 6 adds the search button and the calendar button at
  the right of the same row.
- Below it, a full-height editor showing the raw body with Markdown syntax
  highlighting only: headings and strong bold, emphasis italic; syntax marks,
  URLs and quotes muted. No rendering, preview, lint or completion. The
  keyboard's autocorrect, autocapitalize and spellcheck stay on.
- Mod-s (Cmd-S on Mac), anywhere on the page, formats the body with tidy's Markdown formatter, built to wasm in
  `packages/tidy-markdown` and fetched when the editor mounts. It is an ordinary edit: undoable, and saved by
  autosave. The palette's "Format entry" command does the same, for iPhone, which
  has no such shortcut.

- Saving has no button and no indicator. Two messages appear above the editor when it
  fails: unsent text has waited for 30 seconds or was refused, or the device cannot keep
  the text.
- The editor is read-only while the body loads, for at most 3 seconds. Then the user can
  type without it, and a message says that the text will be added to the end of that day.
- Text from the server waits while the user converts Japanese input
  (`src/features/editor/conversion.ts`). So does the automatic save, except when the user
  leaves the page.
- `src/features/editor/binding.ts` passes edits between CodeMirror and Yjs. Don't replace
  it with `y-codemirror.next`, which breaks characters that take two UTF-16 units, such
  as 𠮷 and emoji.

## Calendar popup

- Opened by the calendar button; a bottom sheet on small touch screens.
  `en-US`, short weekday and month names, weeks start on Sunday.
- Days with an entry show a dot, loaded for the visible month while the popup
  is open.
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
  `CommandPalette` (the entry page passes a `search` that calls `GET /api/search`), loaded through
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
