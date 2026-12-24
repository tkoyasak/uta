# Requirements

This page lists what Uta must do, independent of the current code. It is the
target for the redesign. The pages in `docs/agents/` describe the app as it runs
today, and where the two differ, this page is the goal.

"Entry", "entry date" and "body" have the meanings in the
[glossary](agents/glossary.md). Two more terms are used here:

- **Unsent text** is text that the user typed and the server has not confirmed.
- **Edits made apart** are edits to the same date from two editors, on two
  devices or in two tabs, where neither had received the other's edit.

## Priorities

When two requirements conflict, the earlier one wins:

1. Text the user typed is not lost.
2. Writing starts fast and is not interrupted.
3. The app needs little upkeep and costs close to nothing.
4. The owner gets to try new technology.

## Users and access

- U1. The owner is the only user. They write from a Mac browser and from Safari on
  an iPhone.
- U2. Nobody else can read the diary. Cloudflare Access does all of the login.
  The app takes no part in it and has no code for it.
- U3. Cloudflare may hold the diary in readable form. The app does not encrypt it
  on the device.
- U4. A page on another website cannot read or change the diary through the owner's
  browser.

## Entries

- E1. A date has at most one entry. Its body is plain text, Markdown by
  convention, and is stored exactly as typed.
- E2. A date whose body is empty or only whitespace has no entry.
- E3. A day starts at midnight in `Asia/Tokyo`, wherever the device is.
- E4. The user can write any date up to today, and no later date.

## Writing

- W1. Opening the app shows today, ready to type. On an iPhone, one tap brings up the
  keyboard.
- W2. Saving is automatic, about 1 second after typing stops and at once when the
  user leaves the page. There is no save button and no indicator while saving
  works.
- W3. The editor colors Markdown syntax. It has no preview. Formatting the body
  is a command that the user runs, and it can be undone.
- W4. Undo works while the page stays open. It takes back only what the user did in
  this editor, never text that arrived from the server.
- W5. When a page comes back to the front, it brings in edits from other devices.
  The cursor keeps its place in the text.
- W6. Text that arrives from the server waits while the user is converting Japanese
  input. It never breaks or doubles the text being converted.

## Without a connection

No connection means that the server gives no usable answer, whatever the reason:
no network, a server error, or no answer within 3 seconds. The same rules apply to
every date.

- N1. The app opens without a connection, on any date. If the network does not answer
  within 3 seconds, the page opens from the files on the device.
- N2. While a date's body is loading, the editor takes no typing. This lasts at most
  3 seconds, and there is no wait when the device knows that it is offline. After
  that the editor opens with that date's unsent text, so the user can go on with
  it. If the device does not have the body either, the editor says that the text
  will be added to the end of that day.
- N3. Text typed without the body is added to the end of the entry, after a blank
  line. If the date has no entry, the text becomes the entry.
- N4. If the page is still open when the body arrives, the body appears above the
  text, and the cursor keeps its place in the text.
- N5. If the connection drops after the body was loaded, the user keeps editing
  that body.
- N6. Unsent text is sent without user action once there is a connection, for
  every date and not only the open one. The app must be open for that.
- N7. Search and the calendar's marks need a connection. Choosing a date does not.
- N8. Without a connection, the device's clock decides which day is today. If the
  server refuses the date because it is still ahead, the text stays on the
  device and is sent again later.

## Text on the device

- D1. The device keeps unsent text and deletes it after the server confirms it.
- D2. For a date with unsent edits to a loaded body, the device also keeps that
  day's body until the server confirms the edits. It keeps no other diary text, and
  neither does the browser's cache.
- D3. Unsent text survives closing the tab, a crash and a restart. It comes back
  without a question.
- D4. Two tabs on the same date never overwrite each other's unsent text.
- D5. The app asks the browser not to clear its storage. If the storage fails, the
  app still edits and sends, and says that closing it would lose unsent text.
- D6. A new version of the app can read the unsent text that an older version left.

## Saving and merging

- S1. Edits made apart are merged without asking. Text that either side added stays
  in the entry.
- S2. If both sides changed the same words, the merge can mix or double them. This
  is accepted, because K2 keeps both texts. For example:
  - 10:30 changed to 11:30 on one device and to 10:45 on the other becomes 11:45.
  - 晴でし corrected to 晴でした on both devices becomes 晴でしたた.
  - Formatting the same body on both devices can repeat lines.
- S3. Every editor of a date ends with the same body once all edits have been sent
  and received, in whatever order they arrived.
- S4. Sending the same edit again has no further effect, even when the reply was
  lost, the app closed, another device saved in between, or a second tab sent it
  too.
- S5. The server confirms an edit only after it is stored.
- S6. No merge depends on comparing clocks.
- S7. The app says so when unsent text cannot be sent for 30 seconds or is refused,
  including text of a date that is not open. The message suggests reopening the
  app.

## Finding

- F1. A calendar marks the days that have an entry.
- F2. Body search finds any literal text, including one or two Japanese
  characters. English letters match in upper and lower case.
- F3. Every match can be reached, newest first.
- F4. Changing the date, searching and formatting all work from the keyboard.

## Keeping the diary

- K1. The server keeps earlier bodies of each entry in full: about every 10 minutes
  of editing, always before a deletion, and before a save that removes 100 characters
  or more.
- K2. When the server merges edits made apart, it also keeps the body of each side
  from before the merge.
- K3. The app has no screen for this history. The owner reads or deletes it on the
  server. Text deleted from the diary therefore stays in the history.
- K4. The owner can download a full copy of the diary with a tool that Cloudflare
  provides. The app needs no feature for this.

## Size and speed

- Z1. The app handles 30 years of entries, about 11,000 rows.
- Z2. On a normal connection, a date is ready to type within 1 second
  and search answers within 1 second at that size.

## Look and platform

- P1. The layout is made for the iPhone first and also fits a Mac browser. It
  follows the system's light or dark mode.
- P2. Cloudflare hosts the app. Every other technology is open to change.
- P3. The interface is in English, as it is today.

## Out of scope

- Images and Markdown export. They may come later, so the design must not rule
  them out.
- Reading saved entries, searching, or seeing marks without a connection.
- Live updates between two devices that are both open.
- Installing the app on the iPhone home screen. It may come later.
- Moving to the new day by itself. A page left open stays on its date.
- A history screen, a native app, sharing, notifications, tags, mood records, AI
  features, and import from other diaries.

## Chosen approach for saving

This section records a design choice, not a requirement. A throwaway prototype
tested it on a Mac, with a local server and headless Chromium:

- 20,500 random runs with lost replies, crashes, deletions and three devices lost
  and doubled nothing, and every editor ended with the same body.
- After the server was killed in the middle of saves, three times, every confirmed
  edit was still there.
- Text from another tab waited until the Japanese conversion ended.
- Changing 𠮷 to 𠮟, or one emoji to another, first stored a broken character while the
  editor looked right. The random runs had missed it, because they typed only
  characters that take one UTF-16 unit. The design below includes the fix, which
  passed 60,000 random edits with such characters.
- A search without a match over 11,000 entries took about 0.15 seconds.

The first deploy on 2026-12-24 worked behind Access, and the owner found no problem in
Safari on an iPhone. Not tested yet: opening the page without a connection.

The design is:

- [Yjs](https://docs.yjs.dev/) merges the edits. The app does not define its own
  merge, versions or conflict detection.
- The app passes edits from CodeMirror to Yjs itself, in about 40 lines, and always as
  whole characters. The ready-made `y-codemirror.next` can split a character, and Yjs
  then replaces both halves.
- The device sends edits over plain HTTP, and the reply is the confirmation in S5.
  Live updates are out of scope, so there is no WebSocket. A save sends only what
  changed. The whole document is sent when the device does not know what the server
  has, or when edits made apart are merged, because K2 needs the device's body.
- One Durable Object holds the whole diary: the Yjs documents, the plain text for
  search and the calendar, and the history. There is one user, so one object is
  enough, and nothing has to be copied to a second database.
- The Yjs documents and the plain text are in separate tables. A search then does
  not read past the Yjs data, which made it about 2.5 times faster. Typed through
  a Japanese input method, a document takes about 2.5 times the bytes of its body.
- Its SQLite storage and the Yjs merge are both synchronous. As long as a save does
  not await anything between its read and its write, no other save runs in between.
- K4 is met by
  [`cf durable-objects export`](https://developers.cloudflare.com/changelog/post/2026-12-22-durable-objects-export/),
  which writes a SQLite file of the object as it is now or was in the last 30 days.
  The newest writes can be missing from it.

These alternatives were rejected:

- Asking the user which text to keep. The app would have to define its own
  protocol, and simulations of three drafts of one found lost or doubled text.
- `@codemirror/collab`. Editors ended with different text in the simulation when
  they received updates in smaller batches.
- The same tables in D1. Void's database commands would work on them, but the app
  would need its own check and retry for two saves at once.
- Zero does not accept writes without a connection. LiveStore expects all data to
  fit on the device, which D2 rules out.

## Chosen stack

This section also records a design choice. Each option was built with the same
features in a scratch copy and driven through the same steps.

- **React for the page.** Solid was slightly ahead: its JavaScript was 282 KB
  instead of 323 KB (gzip), and the editor appeared 0.05 seconds sooner on a CPU
  slowed to a quarter. Both are far inside Z2, so upkeep decides. TanStack Router
  for Solid 2 is still a release candidate, and the shared lint rules only
  understand React.
- **Cloudflare's own tools instead of Void.** Void was chosen for its D1 schema,
  migrations and deploy, and D1 is no longer used. Void has no migrations for a
  Durable Object's tables either. Without it, one setting says which requests run
  the Worker, and pages can carry security headers without running the Worker. The
  app loses Void's typed `fetch` and types its few API calls itself. The first deploy
  with `cf` worked on 2026-12-24.
- Vite+, TanStack Router, ui-sdk and CodeMirror stay.
