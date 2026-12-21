# Glossary

- **Entry**: the diary text for one entry date. At most one per date.
- **Entry date**: the calendar day (`YYYY-MM-DD`, `Asia/Tokyo`) an entry
  belongs to. Chosen by the user; not derived from when it was written.
- **Today**: the current date in `Asia/Tokyo`, computed on the server.
- **Body**: an entry's text, Markdown by convention.
- **Entry document**: the Yjs document holding an entry's body, one per entry
  date, kept in each device's IndexedDB and in the date's Durable Object
  (`EntryDocument`). D1's `entries` row is written from it.
- **Version**: a past body of an entry in `entry_versions`, recorded by the
  server or sent by a device before it syncs.
- **Calendar popup**: the date picker opened from the entry page's top bar.
- **Marked day**: a day shown with a dot in the calendar because it has an
  entry.
