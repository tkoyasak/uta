# Glossary

- **Entry**: the diary text for one entry date. At most one per date.
- **Entry date**: the calendar day (`YYYY-MM-DD`, `Asia/Tokyo`) an entry
  belongs to. Chosen by the user; not derived from when it was written.
- **Today**: the current date in `Asia/Tokyo`, computed by the device's clock.
- **Body**: an entry's text, Markdown by convention.
- **Entry document**: the Yjs document holding an entry's body, one per entry
  date, kept in each device's IndexedDB and in the date's Durable Object
  (`EntryDocument`). D1's `entries` row is written from it.
- **Version**: a past body of an entry in `entry_versions`, recorded by the
  server or sent by a device before it syncs.
- **Unstored edits**: edits a device made to a date that the server has not
  confirmed it stores. The device keeps a `uta:unstored:<date>` key in
  `localStorage` until `/sync/<date>/stored` covers its whole document.
- **Index**: the device's list of entry dates (`uta:entries`), fetched from
  D1 at each start and updated when the server stores this device's edits.
- **Eviction**: deleting a date's copy from the device's IndexedDB after 30
  days without opening it, once the server confirms it stores the whole
  document (`evictStale` in `src/entities/entries/replica.ts`).
- **Calendar popup**: the date picker opened from the entry page's top bar.
- **Marked day**: a day shown with a dot in the calendar because it has an
  entry.
