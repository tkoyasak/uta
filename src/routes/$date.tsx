import { createFileRoute } from "@tanstack/solid-router";
import { Show, untrack } from "solid-js";
import { EntryEditor } from "../features/editor/components/EntryEditor";
import { loadEntryPage } from "../entities/entries/entries.functions";
import { formatEntryDate } from "../libraries/date";

export const Route = createFileRoute("/$date")({
  loader: ({ params }) => loadEntryPage({ data: params.date }),
  // Never reuse a visited date's data: the editor opens from it, and the entry changes without the router knowing.
  gcTime: 0,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${formatEntryDate(loaderData.date)} | uuu` : "uuu" }],
  }),
  component: EntryPage,
});

function EntryPage() {
  const page = Route.useLoaderData();
  // Recreate per date so the text, error and draft belong to exactly one entry date.
  return (
    <Show when={page().date} keyed>
      {(date) => {
        // The entry as opened: later loader refreshes (after a save) must not re-offer the draft.
        const opened = untrack(() => page().entry);
        return <EntryEditor date={date} today={page().today} opened={opened} />;
      }}
    </Show>
  );
}
