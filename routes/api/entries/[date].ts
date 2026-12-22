import { defineHandler } from "void";
import { EntryParams, SaveEntryBody } from "../../../src/entities/entries/entries";
import { getEntry, saveEntry } from "../../../src/entities/entries/entries.server";
import { isOpenableDate, todayIn } from "../../../src/libraries/date";

// Returns today with the entry rather than trusting the device's clock: the loader must redirect by the clock that judges saves.
// Wrapped in an object: Void answers a bare `null` with 204 and no body, which void/client reads as undefined.
export const GET = defineHandler.withValidator({ params: EntryParams })(async (_c, { params }) => {
  const today = todayIn();
  return {
    today,
    entry: isOpenableDate(params.date, today) ? await getEntry(params.date) : null,
  };
});

export const PUT = defineHandler.withValidator({ params: EntryParams, body: SaveEntryBody })(async (
  c,
  { params, body },
) => {
  if (!isOpenableDate(params.date, todayIn())) {
    return c.text("This date cannot be saved", 422);
  }
  await saveEntry(params.date, body.body, new Date());
  return c.body(null, 204);
});
