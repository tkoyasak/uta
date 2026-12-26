# Glossary

[requirements.md](../requirements.md) defines unsaved text, draft and conflict.

- **Entry**: the diary text for one entry date. At most one for each date.
- **Entry date**: the calendar day (`YYYY-MM-DD`) that an entry belongs to. The user chooses it.
  It does not say when the text was written.
- **Today**: the current day in `Asia/Tokyo`, by the server's clock.
- **Body**: an entry's text, Markdown by convention.
- **Version**: the name of one save, a UUID made by the device. Versions have no order.
- **Replaces**: the versions that the text of a save is known to build on.
- **Refusal**: the server's answer 409 to a save. Not every refusal is a conflict.
- **Built upon**: a save that arrived and that other text has replaced since.
- **Refresh**: loading an open date again when the user comes back to the page.
- **Leftover**: a draft of a date that no editor has open.
- **Marked day**: a day with a dot in the calendar, because it has an entry.
- **Palette**: the dialog that finds commands, dates and entries.
- **Part**: a piece of the page's code that loads after the editor.
