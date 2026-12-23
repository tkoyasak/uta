# Content model

Terms are defined in [glossary.md](glossary.md).

## Entry

- At most one entry per entry date; the date is the primary key.
- The body is stored verbatim and never rendered.

## Dates

- "Today" is computed by the Worker in the fixed time zone `Asia/Tokyo`,
  regardless of where the device is. The page shows the device's own reading of it
  until stage 3 of [the plan](../plan.md).
- There is no day-boundary offset: midnight in `Asia/Tokyo` starts a new day.
  To file a late-night entry under the previous day, pick that day in the
  calendar.
- Future dates are invalid: they cannot be opened, picked or saved.
- The entry date is chosen by the user (calendar); it defaults to today.
