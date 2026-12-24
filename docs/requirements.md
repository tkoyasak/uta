# Requirements

This page lists what Uta must do. It was rewritten on 2026-12-26 to drop writing without a
connection. The app is not rebuilt yet, and the [plan](plan.md) says how it will be. Until then,
`docs/agents/` describes the app that runs now, and the codes there, such as K2, point to
[the earlier requirements](https://github.com/tkoyasak/uta/blob/349f635/docs/requirements.md).

"Entry", "entry date" and "body" have the meanings in the
[glossary](agents/glossary.md). Three more terms are used here:

- **Unsaved text** is a body with changes that the server has not confirmed.
- A **draft** is the copy of unsaved text that the device keeps.
- A **conflict** is an attempt to save a body when the server's body has changed since the
  editor loaded it.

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
- E3. A day starts at midnight in `Asia/Tokyo`, wherever the device is. The server's
  clock decides which day is today.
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
- W5. When a page without unsaved text comes back to the front, it shows the server's
  current body. The cursor keeps its place in the text.
- W6. Text that arrives from the server waits while the user is converting Japanese
  input. It never breaks or doubles the text being converted.

## Connection

- C1. The app needs a connection to open, to show a date, to search and to mark the
  calendar.
- C2. The editor takes no typing until the date's body has loaded. If loading fails, the
  app says so and tries again by itself until it works.
- C3. If the connection drops after the body has loaded, the user keeps typing. The app
  tries again to save until the server confirms the text.
- C4. If an open page no longer works because a new version of the app was deployed, the
  app reloads by itself. It first stores the draft and waits for a pause in typing. It
  does not reload if the draft could not be stored, or again if the first reload did not
  help.

## Saving

- S1. Each save sends the whole body and names the server's version that it started from.
- S2. The server refuses a save that is a conflict and leaves the entry as it is. It
  never replaces a body that the editor has not loaded, unless the user chooses that
  in S3.
- S3. On a conflict, the app says that the date was changed elsewhere and stops saving it.
  The user's text stays in the editor and in the draft. The user either replaces the
  server's body with this text or loads the server's body in its place. The text that the
  user gives up is not kept. A conflict is the only error that asks the user to decide.
- S4. A save whose reply was lost is not a conflict with the user's own next save, even if
  the app was closed in between. Sending the same save again has no further effect.
- S5. The server confirms a save only after it is stored.
- S6. Finding a conflict does not depend on comparing clocks.
- S7. The app says so when text could not be saved for 30 seconds. It keeps trying, and
  the message goes away once the text is saved.

## Drafts

- D1. The device keeps a draft from the moment the user types until the server confirms
  the text. It keeps no other diary text, and neither does the browser's cache.
- D2. A draft survives closing the tab, a crash and a restart.
- D3. Opening a date that has a draft puts the draft in the editor and saves it, without a
  question. If the server's body has changed since, S3 applies.
- D4. While the app is open, it also saves the drafts of dates that are not open. If one of
  them is a conflict, the app names its date, and S3 applies once the user opens it.
- D5. The device keeps one draft for each date. If two tabs have unsaved text for the same
  date, only the text typed last is sure to survive closing both. This is accepted.
- D6. If the device's storage fails, the app still edits and saves.
- D7. A new version of the app can read the drafts that an older version left.

## Finding

- F1. A calendar marks the days that have an entry.
- F2. Body search finds any literal text, including one or two Japanese
  characters. English letters match in upper and lower case.
- F3. Every match can be reached, newest first.
- F4. Changing the date, searching and formatting all work from the keyboard.

## Keeping the diary

- K1. The server keeps only the current body of each entry, and no history. The only way
  back to an earlier body is to restore the whole database with Cloudflare's own tool,
  which reaches back 7 days on the free plan.
- K2. The owner can download a full copy of the diary with a tool that Cloudflare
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

- Opening the app, reading or starting to write without a connection.
- Merging edits from two devices, and live updates between two that are both open.
- Entries written before the rebuild. The rebuilt app starts with an empty diary.
- Images and Markdown export. They may come later, so the design must not rule
  them out.
- Installing the app on the iPhone home screen. It may come later.
- Moving to the new day by itself. A page left open stays on its date.
- A history of earlier bodies, a native app, sharing, notifications, tags, mood records, AI
  features, and import from other diaries.
