import { createFileRoute, redirect, useNavigate } from "@tanstack/solid-router";
import { Show, untrack } from "solid-js";
import { fetch } from "void/client";
import type { SavedEntry } from "../entities/entries/entries";
import { CalendarPopup } from "../features/calendar/CalendarPopup";
import { EntryEditor } from "../features/editor/EntryEditor";
import type { EditorHandle } from "../features/editor/MarkdownEditor";
import { CommandPalette } from "../features/palette/CommandPalette";
import type { PaletteCommand } from "../features/palette/palette";
import { formatEntryDate, isEntryDate, isOpenableDate } from "../libraries/date";
import "./$date.css";

export const Route = createFileRoute("/$date")({
  // Only the format: whether a date is in the future is the Worker's call, made in the loader.
  beforeLoad: ({ params }) => {
    if (!isEntryDate(params.date)) {
      throw redirect({ to: "/" });
    }
  },
  loader: async ({ params, abortController }) => {
    const { today, entry } = await fetch("/api/entries/[date]", {
      params: { date: params.date },
      signal: abortController.signal,
    });
    if (!isOpenableDate(params.date, today)) {
      throw redirect({ to: "/$date", params: { date: today } });
    }
    return { date: params.date, today, entry };
  },
  // Never reuse a visited date's data: the editor opens from it, and the entry changes without the router knowing.
  gcTime: 0,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Uta – ${loaderData.date}` : "Uta" }],
  }),
  component: EntryPage,
});

function EntryPage() {
  const page = Route.useLoaderData();
  const navigate = useNavigate();

  const search = async (
    query: string,
    { signal }: { signal: AbortSignal },
  ): Promise<Array<PaletteCommand>> => {
    const hits = await fetch("/api/search", { query: { q: query }, signal });
    return hits.map((hit) => ({
      value: `entry:${hit.date}`,
      label: `${formatEntryDate(hit.date)}  ${hit.snippet}`,
      // The query is a keyword so the default fuzzy filter keeps every hit.
      keywords: [query],
      run: () => void navigate({ to: "/$date", params: { date: hit.date } }),
    }));
  };

  return (
    <Show when={page().date} keyed>
      {(date) => {
        // The entry as opened: later loader refreshes (after a save) must not re-offer the draft.
        const opened = untrack(() => page().entry);
        return <EntryForDate date={date} today={page().today} opened={opened} search={search} />;
      }}
    </Show>
  );
}

interface EntryForDateProps {
  date: string;
  today: string;
  opened: SavedEntry | null;
  search: (query: string, context: { signal: AbortSignal }) => Promise<Array<PaletteCommand>>;
}

function EntryForDate(props: EntryForDateProps) {
  let editor: EditorHandle | undefined;
  // Formats through the editor's own Mod-s action; setting the body would replace the whole document.
  const commands: Array<PaletteCommand> = [
    {
      value: "format",
      label: "Format entry",
      keywords: ["prettify", "tidy"],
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
          {formatEntryDate(props.date)}
        </h1>
        <CommandPalette today={props.today} commands={commands} search={props.search} />
        <CalendarPopup date={props.date} today={props.today} />
      </header>
      <EntryEditor
        date={props.date}
        opened={props.opened}
        onReady={(handle) => (editor = handle)}
      />
    </div>
  );
}
