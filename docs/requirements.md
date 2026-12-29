# Requirements

Uta holds one entry for each day up to today. The body of an entry is Markdown, written as plain text.

When two of these conflict, the earlier one wins:

1. Text the user typed is not lost.
2. Nobody but the owner can read or change the diary.
3. Writing is not interrupted. Saving needs no button, and shows nothing while it works.
4. The app needs little upkeep and stays on Cloudflare's free plan.
5. The owner gets to try new technology.

The owner is the only user, in Safari on an iPhone first and in a browser on a Mac. The interface is in
English. A day starts at midnight in Tokyo, wherever the device is.

Cloudflare hosts the app and may hold the diary in readable form. Cloudflare Access is the only login, and
the app has no code for it. Every other technology is open to change.

On a normal connection, another date is ready to type and a search answers within 1 second, also with 30
years of entries, about 11,000. A search finds any text, even a single Japanese character.

## Accepted

- The first load may take longer.
- The server keeps no earlier text. The only way back is to restore the whole database.
- The app needs a connection to open, but not to go on typing.
- If two tabs hold unsaved text for one date and both close, only the text typed last is sure to survive.
  Choosing a text in a conflict counts as typing it.
- If the device's storage fails, text that was not saved goes with the page.
- Safari may delete a draft after about a week without a visit.
- A body over 1,000,000 bytes is never saved, and the app does not say why.

## Out of scope

- Merging edits from two devices, and live updates between them.
- Moving to the new day by itself.
- A history of earlier texts, a native app, sharing, notifications, tags, mood records, AI features, and
  import from other diaries.
- Images, Markdown export and the iPhone's home screen. They may come later, so don't rule them out.
