# UI

Mobile-first (iPhone Safari / home-screen web app), also used on a Mac browser.

## Routes

- `/` → redirect to today's entry page (`Asia/Tokyo`).
- `/$date` (`YYYY-MM-DD`) → the entry page for that date. Malformed or future
  dates redirect to today.

## Entry page

- At the top, the date as a display-only `###### YYYY-MM-DD Day` heading (not
  part of the stored body), with the calendar button at the right of the same
  row.
- Below it, a full-height editor showing the raw body with Markdown syntax
  highlighting only: headings and strong bold, emphasis italic; syntax marks,
  URLs and quotes muted. No rendering, preview, lint or completion. The
  keyboard's autocorrect, autocapitalize and spellcheck stay on.
- Mod-s (Cmd-S on Mac), anywhere on the page, formats the body with dprint's Markdown plugin, whose
  wasm is fetched on first use. It is an ordinary edit: undoable, and saved by
  autosave.
- No save button and no saving indicator. Saving is automatic: about 1 s after
  the last keystroke, and at once when the page is hidden or another date is
  picked. One save runs at a time; edits made meanwhile go in a follow-up
  save. A failed save shows an error alert and stops; the next edit retries.
- A date with no entry opens an empty editor; the first save creates it.
- The route keeps no cached loader data (`gcTime: 0`): the editor opens from
  it, and a cached copy would be stale after the editor's own saves.

## Draft

- While typing, the current text is kept in `localStorage` per date. A
  successful save clears it, unless more was typed meanwhile.
- On opening a date whose draft is newer than the server's `updated_at`, a
  dialog asks 復元 or 破棄. Only those two answers close it, and only 破棄
  clears the draft. Restoring counts as an edit, so autosave saves it.
- Drafts are per device and never synced.

## Calendar popup

- Opened by the calendar button; a bottom sheet on small touch screens.
  `en-US`, short weekday and month names, weeks start on Sunday.
- Days with an entry show a dot, loaded for the visible month while the popup
  is open.
- Future days and months after today's are disabled.
- Tapping a day navigates to `/$date`.

## Home-screen install

- A web app manifest and icons in `public/app/` let the app open full-screen
  from the iPhone home screen. No service worker, no offline support.
