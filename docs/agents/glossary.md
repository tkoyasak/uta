# Glossary

- **Entry**: the diary text for one entry date. At most one per date.
- **Entry date**: the calendar day (`YYYY-MM-DD`, `Asia/Tokyo`) an entry
  belongs to. Chosen by the user; not derived from when it was written.
- **Today**: the current date in `Asia/Tokyo`, computed by the Worker. The
  device's clock does not decide it.
- **Body**: an entry's text, Markdown by convention.
- **Draft**: unsaved text for an entry date kept in the device's
  `localStorage`; cleared on successful save, unless more was typed meanwhile.
- **Calendar popup**: the date picker opened from the entry page's top bar.
- **Marked day**: a day shown with a dot in the calendar because it has an
  entry.
