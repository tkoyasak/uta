# User interface

What the page does and why, where the code does not say it. The layout is made for Safari on an
iPhone first.

## Address and date

- `/` is today and `/YYYY-MM-DD` is that date. Any other path becomes `/`, and so does a date
  that the server says is later than today.
- `/` does not redirect. The server's answer names the date, which then stays, so that a page left
  open overnight does not move to the new day.
- Only the server says which day is today. The device's clock is used for one question: whether the
  day that the server named last may be over.
- Going to today and picking a date are two requests, also for the date that was today last. Once that
  day may be over, the first asks the server again, with no date in the header until it answers. The
  second leads to the date's own address.

## Editor

- The body is shown as typed, with colors for Markdown and no preview. The colors come from
  `markdownLanguage`. `markdown()` would also load the parsers for HTML, CSS and JavaScript, and
  edit lists on Enter.
- Enter inserts a line break and nothing else. CodeMirror's default indents, and deletes white
  space around the cursor, including the full-width space that starts a Japanese paragraph.
- The editor binds the keys for text of the platform, and undo. CodeMirror's `defaultKeymap` would add
  keys for code, which take the browser's Back and Forward and move or delete whole lines.
- Autocorrect, autocapitalize and spellcheck stay off, as CodeMirror sets them. They change or
  mark text that has to be stored as typed.
- The server's text comes in as the smallest change that splits no character, such as an emoji. It
  is marked so that undo skips it.
- What the editor gives to `onEdit` comes back through the `body` prop. `Incoming` in `sync.ts`
  tells such an echo that comes back late from new text of the server.
- Safari can leave out `compositionend`. The editor and `reload.ts` therefore also end a
  conversion on an `input` event that is not part of one. WebKit also sends none if the page moves the
  focus during a conversion. The editor then sends the event itself.

## Formatting

Mod-S (Cmd-S on a Mac) formats the body, and so does "Format entry" in the palette, for an iPhone
without a keyboard. The result goes in as separate changes, so that the cursor keeps its place, and
as one step of undo. Formatting waits for the end of a conversion and gives up after 10 seconds. A
formatter that failed to load goes on loading, for the next time.

Formatting tidies white space, blank lines and tables. It keeps list markers, numbers and every
other sign as typed, because in a diary they are often words, such as `1986.` at the start of a
line. In a few cases bmd would still change what the text says. `format` in
`src/web/features/editor/format.ts` then throws, the text stays as it is, and the header says so.

## Messages

Nothing shows while saving works [W2]. Everything that goes wrong is said in one of three places:

- Where the text will be, while a date loads: nothing for 1 second, then that it is loading. That
  loading failed is said at once.
- In the header, one message at a time, in this order: a conflict of the open date, text not saved for
  30 seconds, a failed formatting, and the other dates with a conflict, as a link to the newest. The
  header keeps its height, so that the line being typed does not move. There is room for two lines, on
  a small phone of about 11 letters each.
- In the conflict view.

## Conflict

The user's text stays in the editor, so they can go on typing and undo still works. The server's
text shows beside or above it, with the differences marked, and starts at the first one. The user may
be writing far below, so the message in the header is a button that brings the choice into sight.
The text that is not chosen is discarded, so each button sits at its own text. The buttons work only
after 0.8 seconds, because the view can appear under a finger that is typing.

The marks must not hold up the typing. They follow after 0.3 seconds without a key, and a comparison
that takes more than 50 ms goes on roughly. Then more of the text can be marked than differs.

## Calendar

- It asks for the marked days of the month in sight. If that fails, it says so and tries again while
  the popup is open.
- The header shows the date as a button before the calendar has loaded. A tap on it is remembered and
  opens the calendar once it is there.
- Days after today cannot be chosen. The month and the year are native selects, so that any day
  in 30 years is near.
- The popup gives the focus back to its button a moment after it closes. `pick` therefore moves
  the focus itself, before the page puts it into the editor.

## Palette

- Mod-K or the button in the header opens it. One field finds commands, a date and entries, listed
  in this order.
- Asked for before it has loaded, it opens once it is there, like the calendar, unless the user has
  gone on to something else. iOS shows no keyboard then, because it opens outside of the tap.
- A typed date without a year is the latest such day that is not after today. Full-width digits
  and slashes from a Japanese keyboard count too.
- A search waits for 0.2 seconds without typing and for the end of a conversion. Keep both waits:
  a search without a match reads every entry, and the free plan limits the rows read each day.
- When the text changes, the old matches go at once, so that they never stand under newer text.
  The end of the list loads the next page. A failed request is made again by itself.
- Closing gives the focus back to where it was. `act` closes first and then runs the command, so
  that the command can move the focus.

## iPhone

- Safari opens the keyboard only for a focus that moves during the tap. `openPalette` therefore
  calls `flush()`, and the palette loads right after the editor, before anyone taps.
- Text in an input or a select is 16px or more, or Safari zooms in.
- `interactive-widget=resizes-content` in `index.html` makes the page shorter while the keyboard is
  open, so that the sticky header stays in place. Safari knows it since
  [27.3](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/). In older versions the
  keyboard can push the header out of sight. Do not move it by `visualViewport.offsetTop`: each
  correction comes late, and the header shook while scrolling.
- Do not turn off the bounce at the ends of the page with `overscroll-behavior`. The header then
  stays in place when the page is pulled, but scrolling felt stiff to the owner, and pulling down no
  longer reloaded the page.
- `scroll-padding-top` holds what the header covers, and the editor reads it from there, because
  CodeMirror scrolls by itself.

## Keys

`useShortcut` of ui-sdk handles Mod-K and Mod-S, and pauses them under an open popup. A listener of
our own in `main.tsx` keeps the browser's save dialog away, which `useShortcut` does not do
while it pauses or while the key is held down.

## Reload after a deploy

An open page can ask for a file that the new version no longer has, or for something that the new
API answers with 400, 404 or 405. `src/web/session/reload.ts` then reloads the page [C4]:

- after 2 seconds without typing, outside of a conversion, and only if no text would be lost
- only if `/` names another script than this page runs, or redirects. A part also fails to load
  without a connection, and a reload would then leave the browser's error page.
- not twice within 10 minutes. The time of the last reload is in `sessionStorage`. If the page cannot
  read that, it never reloads by itself.

A part that failed to load is asked for again by itself. Safari before the fix of
[WebKit bug 319492](https://bugs.webkit.org/show_bug.cgi?id=319492) does not ask the server a second
time, whatever the page does. If a part fails again within 10 seconds after `/` has named the same
script, the page therefore reloads too, under the same conditions, and not while the calendar or the
palette is open.

An ended session of Cloudflare Access takes the same way: Access answers the API with a redirect, the
page reloads, and the browser shows the login. The draft is saved after it.
