# Requirements

This page lists what Uta must do, independent of the current code. It is the
target for the redesign. The pages in `docs/agents/` describe the app as it runs
today, and where the two differ, this page is the goal. Terms are defined in
the [glossary](agents/glossary.md).

## Priorities

When two requirements conflict, the earlier one wins:

1. Text the user typed is not lost.
2. Writing starts fast and is not interrupted.
3. The app needs little upkeep and costs close to nothing.
4. The owner gets to try new technology.

## Users and access

- U1. The owner is the only user. They write from a Mac browser and from an
  iPhone home-screen web app.
- U2. Nobody else can read the diary. Cloudflare Access does all of the login.
  The app has no login screen, no login state and no login settings.
- U3. The owner logs in about once a month. When the login has expired, opening
  the app shows the Access login page and not a cached copy of the app.
- U4. Cloudflare may hold the diary in readable form. The app does not encrypt it
  on the device.

## Entries

- E1. A date has at most one entry. Its body is plain text, Markdown by
  convention, and is stored exactly as typed.
- E2. A date whose body is empty or only whitespace has no entry.
- E3. A day starts at midnight in `Asia/Tokyo`, wherever the device is.
- E4. The user can write any date up to today, and no later date.

## Writing

- W1. Opening the app shows today, ready to type.
- W2. An app that was opened on today and comes back to the front on
  a later day moves to the new today, after it hands over any unsent text.
- W3. Saving is automatic. There is no save button and no indicator while saving
  works.
- W4. The editor colors Markdown syntax. It has no preview. Formatting the body
  is a command that the user runs, and it can be undone.
- W5. Undo works while the page stays open.
- W6. When a page comes back to the front with nothing unsent, it shows the
  server's current body.

## Without a connection

No connection means that the server gives no usable answer, whatever the reason:
no network, a server error, an expired login, or no answer within 3 seconds. The same rules apply to every date.

- N1. The app opens without a connection, on any date.
- N2. A date opened without its body shows an empty editor and says that the text
  will be added to the end of that day.
- N3. That text is added to the end of the entry, after a blank line. If the date
  has no entry, the text becomes the entry.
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

- D1. The device keeps text that the server has not confirmed, and deletes it
  after the server confirms it. It keeps no other diary text.
- D2. After an edit to a loaded body, the unsent text is that day's whole body.
  A changed part alone could not be recovered after a conflict.
- D3. Unsent text survives closing the tab, a crash and a restart. It comes back
  without a question unless there is a conflict.
- D4. Two tabs on the same date never overwrite each other's unsent text.
- D5. The app asks the browser not to clear its storage. If the storage fails, the
  app still edits and sends.

## Saving and conflicts

- S1. The server never replaces a body that the editor has not seen.
- S2. If an editor changed a body that was also changed elsewhere, the app shows
  both texts and asks. It does not merge edits to a loaded body by itself.
- S3. The user picks one of three results: this device's text, the other text, or
  the other text with what was written here added to the end.
- S4. Sending the same change again has no further effect, even when the reply was
  lost, the app closed, or another device saved in between.
- S5. No decision about which text is newer depends on a clock.
- S6. The app says so when unsent text cannot be sent for a while or is refused,
  including text of a date that is not open. The message suggests reopening the
  app.

## Finding

- F1. A calendar marks the days that have an entry.
- F2. Body search finds any literal text, including one or two Japanese
  characters.
- F3. Every match can be reached, newest first. The current app shows
  only the newest 20.
- F4. Changing the date, searching and formatting all work from the keyboard.

## Keeping the diary

- K1. The server keeps the full body from before an edit: about every 10 minutes
  of editing, and always before a deletion or before one text replaces another
  in a conflict.
- K2. The app has no screen for this history. The owner reads or deletes it in the
  database. Text deleted from the diary therefore stays in the history.

## Size and speed

- Z1. The app handles 30 years of entries, about 11,000 rows.
- Z2. On a normal connection, a date is ready to type within 1 second
  and search answers within 1 second at that size.

## Look and platform

- P1. The layout is made for the iPhone first and also fits a Mac browser. It
  follows the system's light or dark mode.
- P2. The iPhone can install the app from Safari to the home screen.
- P3. Cloudflare hosts the app. Every other technology is open to change.

## Out of scope

- Images and Markdown export. They may come later, so the design must not rule
  them out.
- Reading saved entries, searching, or seeing marks without a connection.
- Live updates between two open devices, and automatic merging of their edits.
- A history screen, a native app, sharing, notifications, tags, mood records, AI
  features, and import from other diaries.
