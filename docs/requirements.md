# Requirements

Uta is a diary for one person, its owner. It holds one entry for each date up to today. An entry is plain
text, written as Markdown.

The owner writes in Safari on an iPhone first, and in a browser on a Mac. The app lets them:

- write on today or on any earlier date, by the same rules for every date
- see in a calendar which dates have text
- search all entries for any text, even a single Japanese character
- see Markdown in color, and format an entry on command

On the Mac, the keyboard is enough for all of this. The interface is in English. A day starts at midnight in
Tokyo, wherever the device is.

## What matters most

If a change helps one of these and harms another, the earlier one wins. The limits under "Accepted" are known
and need no fix.

### 1. Text that the owner typed is not lost

Text is safe as soon as it is typed, even if the tab closes, the connection fails or a new version is deployed.
The app saves it as it was typed, and only the command to format an entry changes it. If a save would replace
text that the owner has not seen, the app shows both texts and the owner chooses.

Accepted:

- The text that the owner does not choose is gone.
- Text that is only white space is saved as empty.
- The server keeps no earlier text. The only way back is to
  [restore the whole database](deploy.md#restore-an-earlier-state) to a moment in the last 7 days.
- If two tabs hold unsaved text for one date and both close, only the text typed or chosen last is sure to
  survive.
- If the device's storage fails, text that was not saved goes with the page.
- Safari may delete unsaved text from the device after about a week without a visit.
- A text over 1,000,000 bytes is never saved, and the app does not say why.

### 2. Nobody but the owner can read or change the diary

Cloudflare Access is the only login, and the app has no code for it. Of the diary, a device keeps only the
text that the server has not confirmed.

Accepted:

- Cloudflare can read the diary.

### 3. Writing is not interrupted

Saving needs no button and shows nothing while it works. The app gets over failures by itself. If text stays
unsaved, the app says so and goes on trying. The only thing it asks the owner is which of two texts to keep.

On a normal connection, another date is ready to type and a search answers within 1 second, even with 30 years
of entries, about 11,000.

Accepted:

- The first load may take longer.
- The app needs a connection to open, to show another date and to search, but not to go on typing.

### 4. The app needs little upkeep

It stays on Cloudflare's free plan.

### 5. The owner gets to try new technology

Cloudflare hosts the app. Every other technology is open to change.

## Not wanted

- Merging edits from two devices, and live updates between them.
- Moving to the new day by itself.
- A history of earlier texts, and a preview of the Markdown.
- A native app, sharing, notifications, tags, mood records, AI features, and import from other diaries.

Images, Markdown export and the iPhone's home screen may come later, so don't rule them out.
