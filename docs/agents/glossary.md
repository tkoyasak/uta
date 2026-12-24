# Glossary

- **Entry**: the diary text for one entry date. At most one per date.
- **Entry date**: the calendar day (`YYYY-MM-DD`, `Asia/Tokyo`) an entry
  belongs to. Chosen by the user; not derived from when it was written.
- **Today**: the current date in `Asia/Tokyo`, computed by the Worker. The
  device's clock decides it only without a connection.
- **Body**: an entry's text, Markdown by convention.
- **Unsent text**: text the user typed that the server has not confirmed. The device
  keeps it until then.
- **Addition**: unsent text typed before the date's body was loaded. It goes to the end
  of the entry.
- **Edits made apart**: edits to the same date from two editors, where neither had
  received the other's edit. The server merges them and keeps both sides.
- **History**: the earlier bodies of an entry that the server keeps. The app has no
  screen for them.
- **Calendar popup**: the date picker opened from the entry page's top bar.
- **Marked day**: a day shown with a dot in the calendar because it has an
  entry.
- **Search palette**: the dialog that searches bodies, goes to a typed date and runs
  commands.
