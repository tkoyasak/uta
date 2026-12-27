# Decisions

Why Uta is built this way, what was rejected, and what it cannot do. Codes such as S2 point to
[requirements.md](../requirements.md).

"The prototypes" are small versions of the app, built on 2026-12-26 to compare and not kept.

## Saving

- **Save the whole body, and ask on a conflict.** A merge, with Yjs for example, was rejected. The
  requirements leave out merging edits from two devices and starting to write without a
  connection, so it would only add parts.
- **The device names what its save replaces.** A single "last version I saw" is not enough: when a
  reply is lost, the device comes into conflict with its own save. A simulation with late requests,
  lost replies and crashes led to the rules in [saving.md](saving.md).
- **The server remembers the names of earlier versions,** but no earlier text. Without them, a lost
  reply followed by writing on another device asked the user to choose between a text and the same
  text with more in it.
- **D1, not a Durable Object.** An object keeps other saves out while it works between reading and
  writing an entry. One conditional statement needs no such time.
- **No ORM.** There is one table, and the statement that matters is SQL in any case.
- **`localStorage` for drafts, not IndexedDB.** A write ends before the next key is handled, so a
  tab that crashes keeps what was typed.
- **Web Locks for leftovers.** The browser frees the lock when a tab dies.

## Page

- **A single-page app, not SvelteKit, TanStack Start or Void Pages.** The same small diary was built
  six ways. From the second visit on, all were ready to type within 216 to 273 ms. Rendering on the
  server shows the text earlier, but typing waits for CodeMirror either way, and a draft would
  then replace what the server rendered.
- **No router package.** `@solidjs/router` added 9 KB for two paths.
- **The entry is asked for by a script in `index.html`.** The first load of the React prototype
  went from 569 to 510 ms with it.
- **The calendar and the palette load after the editor.** In the prototype this left 133 KB (gzip) of
  206 KB for the first part. `vpr build` prints the sizes of today.
- **Files in `/assets/` have no cache lifetime,** although their names hold a hash. A missing file is
  answered with `index.html`, and a lifetime in `_headers` applies to the path, so to that answer
  too (tried with `vpr preview` on 2026-12-26). A device that asks for a file which the running
  version lacks, as after a rollback, would then keep HTML in place of its JavaScript.
- **Formatting refuses rather than changes a sign.** bmd's default preset renumbers lists and rewrites
  markers, which in a diary are often words. The preset `preserve` keeps most of them, and `format.ts`
  compares what both texts say, for the cases that no option covers.

## API

Weighed on 2026-12-27 against [hono-kit](https://github.com/ashunar0/hono-kit), whose rules
[api.md](api.md) borrows from.

- **Not hono-kit itself.** It needs drizzle-orm, which the line on ORMs above rules out, reads a
  signed-in user that Access makes unneeded, and had 8 releases in the two months before. Its routes
  by folder and generated files do not pay for four routes.
- **No `Result` library.** Only `saveEntry` fails in an expected way, so a union
  of two cases says it without another package to update. [api.md](api.md) says when to change this.
- **No codes in the failures.** Each status has one cause, and a 409 in a new shape would reach
  pages that have not reloaded, as [api.md](api.md) explains.
- **One file of routes.** `/dates` and `/search` read the same table as `/entries`, so the four
  routes are one resource.
- **A lint plugin of our own, for two rules.** It sees the syntax only: a rule that needs types,
  such as an unused result, cannot be written as a JS plugin, and a method taken out of the context
  passes it. Whether the routes stay chained is checked by the types of the tests instead.

## Stack

Trying new technology is one of the [priorities](../requirements.md#priorities), after safe text,
fast writing and little upkeep.

- **Solid 2 and ui-sdk** are the owner's choice.
- **`cf`, not Void.** Void had 53 stable releases in 90 days, and `cf` covers what this app needs
  from it.
- **Valibot, not ArkType.** ArkType needs a build plugin, and two settings that keep a second copy
  out. Four routes do not earn that.
- **`@hono/valibot-validator`, not `@hono/standard-validator`.** The second one is for any library with
  Standard Schema. All schemas here are Valibot's, and it needs one more package.
- **`useShortcut` of ui-sdk, not TanStack Hotkeys.** ui-sdk brings it anyway, and it saved 12 KB.
- **`@cloudflare/vitest-plugin`** is the new name of `@cloudflare/vitest-pool-workers`, which gets no
  more updates. With `config: true` it reads `cloudflare.config.ts`.
- **`instr` for the search, not `LIKE`.** `LIKE` gives `%` and `_` a meaning, and D1 refuses patterns
  over 50 bytes.

## Measured

On 2026-12-26, on localhost:

- The time from opening the page to an editor that has the focus and takes typing was 226 to 263 ms
  with an empty cache and 229 to 243 ms with a warm one. These are the medians of three sets of 5 runs
  of the production build in headless Chrome, with nothing slowed down. A real connection adds to it.
- A search over 11,000 entries took 17 to 74 ms at the API (medians of 5 runs for four searches).
- The property test of saving passed 120,000 runs, 24,000 for each setup.

## Known limits

- **A body over 1,000,000 bytes is not saved.** The open date says so after 30 seconds, as for any
  text that is not saved, but not why. A draft of another date that is too long is tried again
  every 8 seconds and named nowhere, until its date is opened. A check on the page was tried on
  2026-12-27 and taken out: it stopped saving in cases that the tests did not reach.
- **`replaces` has no bound.** A device adds a version to it for each save of new text that gets
  no answer, and starts again after a confirmation. A bound would make a long time without a
  connection end in text that never saves. D1 takes about 50,000 versions in it (2 MB), which takes days of typing
  without a confirmed save. Past that, a save fails like any other, and the draft keeps the text.
- **The range of `/dates` has no bound.** The answer is one short date for each day with an entry,
  under 11,000 for 30 years.
- **No test runs in Safari.** The owner tried the app on an iPhone with iOS 27.3.1: Japanese input,
  scrolling with and without the keyboard, and saving on a switch to another app work. Check them
  again there after a change to the editor or the header. [deploy.md](../deploy.md) has the list.
- ui-sdk is a beta. It had 23 releases in 90 days, so its version is exact. Read its changes before
  you update it.
- Safari may delete a draft after about a week without a visit.
- A save of more than 60 KiB can be cut off when its page closes, because browsers refuse larger
  requests with `keepalive`. Its draft stays and is saved the next time the app is open.
- If a leftover cannot be saved for 30 seconds, no message says so. Only a conflict is named.
- A browser needs Web Locks. Safari has them since version 15.4.
- If the device's storage does not work, text can be lost: when the page closes before it was saved, or
  when the user leaves a date that has a conflict. No message says so in the second case.
- If a reply was lost, the tab was closed and another device went on, the page shows the older text for
  a moment when it opens. Typing in that moment raises a conflict.
- A page left open on `/` over midnight that then reloads, as after a deploy, opens the new day. The
  draft of the day before is still saved.
- A save that is sent again after more than 1,000 newer ones raises an unneeded conflict.
- The browser's own search in the page misses the parts of a very long entry that are out of sight,
  because CodeMirror draws only what is near the screen.
- A long entry opens at its top, with the cursor at its end.
- On the free plan, D1 reads 5 million rows a day. A search without a match reads one row for each
  entry, so 11,000 entries allow about 450 of them.
