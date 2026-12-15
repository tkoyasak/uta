import { createFileRoute, useNavigate } from "@tanstack/solid-router";
import { useServerFn } from "@tanstack/solid-start";
import { Show, untrack } from "solid-js";
import { loadEntryPage, searchEntryBodies } from "../entities/entries/entries.functions";
import { CalendarPopup } from "../features/calendar/CalendarPopup";
import { EntryEditor } from "../features/editor/EntryEditor";
import type { EditorHandle } from "../features/editor/MarkdownEditor";
import { CommandPalette } from "../features/palette/CommandPalette";
import type { PaletteCommand } from "../features/palette/palette";
import { formatEntryDate } from "../libraries/date";
import "./$date.css";

export const Route = createFileRoute("/$date")({
  loader: ({ params }) => loadEntryPage({ data: params.date }),
  // Never reuse a visited date's data: the editor opens from it, and the entry changes without the router knowing.
  gcTime: 0,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Uta — ${loaderData.date}` : "Uta" }],
  }),
  component: EntryPage,
});

function EntryPage() {
  const page = Route.useLoaderData();
  const searchEntryBodiesFn = useServerFn(searchEntryBodies);
  const navigate = useNavigate();

  const search = async (
    query: string,
    { signal }: { signal: AbortSignal },
  ): Promise<Array<PaletteCommand>> => {
    const hits = await searchEntryBodiesFn({ data: query, signal });
    return hits.map((hit) => ({
      value: `entry:${hit.date}`,
      label: `${formatEntryDate(hit.date)}  ${hit.snippet}`,
      // The query is a keyword so the default fuzzy filter keeps every hit.
      keywords: [query],
      run: () => void navigate({ to: "/$date", params: { date: hit.date } }),
    }));
  };

  // Recreate per date so the text, error and draft belong to exactly one entry date.
  return (
    <Show when={page().date} keyed>
      {(date) => {
        // The entry as opened: later loader refreshes (after a save) must not re-offer the draft.
        const opened = untrack(() => page().entry);
        let editor: EditorHandle | undefined;
        // Formats through the editor's own Mod-s action; setting the body would replace the whole document.
        const commands: Array<PaletteCommand> = [
          {
            value: "format",
            label: "Format entry",
            keywords: ["prettify", "dprint"],
            run: () => void editor?.format(),
          },
        ];
        return (
          <div class="entry">
            <header class="entry-header">
              <h1 class="entry-heading">
                <span class="entry-heading-mark" aria-hidden="true">
                  ######{" "}
                </span>
                {formatEntryDate(date)}
              </h1>
              <CommandPalette today={page().today} commands={commands} search={search} />
              <CalendarPopup date={date} today={page().today} />
            </header>
            <EntryEditor date={date} opened={opened} onReady={(handle) => (editor = handle)} />
          </div>
        );
      }}
    </Show>
  );
}
