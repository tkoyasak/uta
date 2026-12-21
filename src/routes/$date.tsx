import { createFileRoute, redirect, useNavigate } from "@tanstack/solid-router";
import { useServerFn } from "@tanstack/solid-start";
import { onSettled, Show } from "solid-js";
import { searchEntryBodies } from "../entities/entries/entries.functions";
import { syncDevice } from "../entities/entries/replica";
import { CalendarPopup } from "../features/calendar/CalendarPopup";
import { EntryEditor } from "../features/editor/EntryEditor";
import type { EditorHandle } from "../features/editor/MarkdownEditor";
import { CommandPalette } from "../features/palette/CommandPalette";
import { SessionNotice } from "../features/session/SessionNotice";
import type { PaletteCommand } from "../features/palette/palette";
import { formatEntryDate, isOpenableDate, todayIn } from "../libraries/date";
import "./$date.css";

export const Route = createFileRoute("/$date")({
  loader: ({ params }) => {
    const today = todayIn();
    if (!isOpenableDate(params.date, today)) {
      throw redirect({ to: "/$date", params: { date: today } });
    }
    return { date: params.date, today };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Uta – ${loaderData.date}` : "Uta" }],
  }),
  component: EntryPage,
});

function EntryPage() {
  const page = Route.useLoaderData();
  const searchEntryBodiesFn = useServerFn(searchEntryBodies);
  const navigate = useNavigate();
  onSettled(syncDevice);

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

  return (
    <Show when={page().date} keyed>
      {(date) => <EntryForDate date={date} today={page().today} search={search} />}
    </Show>
  );
}

interface EntryForDateProps {
  date: string;
  today: string;
  search: (query: string, context: { signal: AbortSignal }) => Promise<Array<PaletteCommand>>;
}

function EntryForDate(props: EntryForDateProps) {
  let editor: EditorHandle | undefined;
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
      <SessionNotice />
      <EntryEditor date={props.date} onReady={(handle) => (editor = handle)} />
    </div>
  );
}
