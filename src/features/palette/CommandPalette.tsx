import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { useAsyncOptions } from "@ui-sdk/react/async-options";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandStatus,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { useId, useState } from "react";
import { todayIn } from "../../../shared/date";
import { formatEntryDate } from "../../libraries/date";
import { parseDateQuery, previousDay } from "./dateQuery";
import type { FoundCommands, PaletteCommand } from "./palette";
import "./CommandPalette.css";

interface Props {
  commands: Array<PaletteCommand>;
  /** Called again with the next `page` while there is more. */
  search: (text: string, page: number, signal: AbortSignal) => Promise<FoundCommands>;
  onPick: (date: string) => void;
}

export function CommandPalette({ commands: given, search, onPick }: Props) {
  const today = todayIn();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const scope = `palette-${useId()}`;

  // Registered here, outside the provider below, so it is suspended while the palette is open.
  useHotkey("Mod+K", () => setOpen(true));

  const found = useAsyncOptions<PaletteCommand>(
    async (text, { signal, page }) => {
      const trimmed = text.trim();
      return trimmed === "" ? [] : search(trimmed, page, signal);
    },
    { minLength: 1 },
  );

  const changeQuery = (next: string, details?: { composing?: boolean }) => {
    setQuery(next);
    found.setQuery(next, details);
  };
  // The search waits while a conversion goes on, and what it holds is then not about the text on screen.
  const status = found.query === query ? found.status : "loading";

  const date = parseDateQuery(query, today);
  const commands: Array<PaletteCommand> = [
    // The query is a keyword so the default fuzzy filter keeps the typed date, whatever its form.
    ...(date === null
      ? []
      : [
          {
            value: `date:${date}`,
            label: `Go to ${formatEntryDate(date)}`,
            keywords: [query.trim()],
            run: () => onPick(date),
          },
        ]),
    ...given,
    {
      value: "today",
      label: "Go to today",
      keywords: ["now"],
      run: () => onPick(today),
    },
    {
      value: "yesterday",
      label: "Go to yesterday",
      keywords: ["previous day"],
      run: () => onPick(previousDay(today)),
    },
    // After a failure, rows from an earlier query would pose as matches for this one.
    ...(found.status === "error"
      ? found.items.filter((item) => item.keywords.includes(query.trim()))
      : found.items),
  ];

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      changeQuery("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger className="button button-icon" aria-label="Search">
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.34-4.34" />
        </svg>
      </DialogTrigger>
      <DialogBackdrop className="palette-backdrop" />
      <DialogContent className="palette" initialFocus="[data-slot='command-input']">
        {/* Exclusive: the editor's page-wide Mod+S must not fire behind the palette. */}
        <HotkeysProvider scope={scope} exclusive>
          <DialogTitle className="palette-sr-only">Search</DialogTitle>
          <Command
            query={query}
            status={status}
            onQueryChange={changeQuery}
            // Not onLoadMore: it stays silent when an earlier search for the same text already got this far.
            onValueChange={(value) => {
              if (value === commands.at(-1)?.value) {
                found.loadMore();
              }
            }}
            onAction={(value) => {
              const command = commands.find((item) => item.value === value);
              changeOpen(false);
              command?.run();
            }}
          >
            <CommandInput
              className="palette-input"
              aria-label="Search"
              placeholder="Search dates or entries"
            />
            <CommandStatus className="palette-status">
              {(state) =>
                state.status === "error" ? (
                  <span className="palette-status-text">Search failed</span>
                ) : state.loading ? (
                  <span className="palette-status-text">Searching…</span>
                ) : (
                  <span className="palette-sr-only">
                    {state.count} {state.count === 1 ? "result" : "results"}
                  </span>
                )
              }
            </CommandStatus>
            <CommandEmpty className="palette-empty">No results</CommandEmpty>
            <CommandList
              className="palette-list"
              onScroll={({ currentTarget: list }) => {
                if (list.scrollTop + list.clientHeight >= list.scrollHeight - 40) {
                  found.loadMore();
                }
              }}
            >
              {commands.map((command) => (
                <CommandItem
                  key={command.value}
                  className="palette-item"
                  value={command.value}
                  label={command.label}
                  {...(command.keywords && { keywords: command.keywords })}
                >
                  {command.label}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </HotkeysProvider>
      </DialogContent>
    </Dialog>
  );
}
