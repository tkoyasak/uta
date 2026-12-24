import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { EntryDate } from "../../shared/date";
import { searchBodies } from "../entities/entries/finding";
import { CalendarPopup } from "../features/calendar/CalendarPopup";
import { EntryEditor } from "../features/editor/EntryEditor";
import type { EditorHandle } from "../features/editor/EntryEditor";
import { CommandPalette } from "../features/palette/CommandPalette";
import type { FoundCommands, PaletteCommand } from "../features/palette/palette";
import { formatEntryDate } from "../libraries/date";
import "./$date.css";

export const Route = createFileRoute("/$date")({
  // Only the format: whether a date is later than today is the server's call.
  beforeLoad: ({ params }) => {
    if (!EntryDate.allows(params.date)) {
      throw redirect({ to: "/" });
    }
  },
  head: ({ params }) => ({ meta: [{ title: `Uta – ${params.date}` }] }),
  component: EntryPage,
});

function EntryPage() {
  const { date } = Route.useParams();
  const navigate = useNavigate();
  const editor = useRef<EditorHandle>(null);
  const lastFound = useRef<string>(undefined);

  const open = (picked: string) => {
    void navigate({ to: "/$date", params: { date: picked } });
  };
  const commands: Array<PaletteCommand> = [
    {
      value: "format",
      label: "Format entry",
      keywords: ["prettify", "tidy"],
      run: () => editor.current?.format(),
    },
  ];
  const search = async (
    text: string,
    page: number,
    signal: AbortSignal,
  ): Promise<FoundCommands> => {
    const before = page === 0 ? undefined : lastFound.current;
    const { hits, hasMore } = await searchBodies({ text, ...(before && { before }) }, signal);
    lastFound.current = hits.at(-1)?.date;
    const items = hits.map((hit) => ({
      value: `entry:${hit.date}`,
      label: `${formatEntryDate(hit.date)}  ${hit.snippet}`,
      // The text is a keyword so that the palette's own filter keeps every match.
      keywords: [text],
      run: () => open(hit.date),
    }));
    return { items, hasMore };
  };

  return (
    <div className="entry">
      <header className="entry-header">
        <h1 className="entry-heading">
          <span className="entry-heading-mark" aria-hidden="true">
            ######{" "}
          </span>
          {formatEntryDate(date)}
        </h1>
        <CommandPalette commands={commands} search={search} onPick={open} />
        <CalendarPopup date={date} onPick={open} />
      </header>
      <EntryEditor
        key={date}
        ref={editor}
        date={date}
        onTooLate={() => void navigate({ to: "/", replace: true })}
      />
    </div>
  );
}
