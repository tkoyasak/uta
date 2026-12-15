import { useNavigate } from "@tanstack/solid-router";
import { HotkeysProvider, createHotkey } from "@tanstack/solid-hotkeys";
import { useAsyncOptions } from "@ui-sdk/solid/async-options";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandStatus,
} from "@ui-sdk/solid/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { For, createMemo, createSignal, createUniqueId } from "solid-js";
import type { Accessor } from "solid-js";
import { formatEntryDate, parseDateQuery, previousDay } from "../../libraries/date";
import type { PaletteCommand } from "./palette";
import "./CommandPalette.css";

interface Props {
  today: string;
  /** Rows from other features, listed after the date rows and before "Go to today". */
  commands?: Array<PaletteCommand>;
  /** Rows for a typed query, listed last. Called once typing pauses; `signal` aborts a superseded call. */
  search?: (query: string, context: { signal: AbortSignal }) => Promise<Array<PaletteCommand>>;
}

export function CommandPalette(props: Props) {
  const navigate = useNavigate();
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const scope = `palette-${createUniqueId()}`;

  // Registered here, outside the provider below, so it is suspended while the palette is open.
  createHotkey("Mod+K", () => setOpen(true));

  const openEntry = (date: string) => {
    void navigate({ to: "/$date", params: { date } });
  };

  const found = useAsyncOptions<PaletteCommand>(
    async (text, { signal }) => {
      const trimmed = text.trim();
      if (trimmed === "" || props.search === undefined) {
        return [];
      }
      return props.search(trimmed, { signal });
    },
    { minLength: 1 },
  );

  const changeQuery = (next: string) => {
    setQuery(next);
    found.setQuery(next);
  };

  const commands = createMemo<Array<PaletteCommand>>(() => {
    const date = parseDateQuery(query(), props.today);
    return [
      // The query is a keyword so the default fuzzy filter keeps the typed date, whatever its form.
      ...(date === null
        ? []
        : [
            {
              value: `date:${date}`,
              label: `Go to ${formatEntryDate(date)}`,
              keywords: [query().trim()],
              run: () => openEntry(date),
            },
          ]),
      ...(props.commands ?? []),
      {
        value: "today",
        label: "Go to today",
        keywords: ["now"],
        run: () => openEntry(props.today),
      },
      {
        value: "yesterday",
        label: "Go to yesterday",
        keywords: ["previous day"],
        run: () => openEntry(previousDay(props.today)),
      },
      // Rows from an earlier query would pose as matches for this one.
      ...(found.status === "error" ? [] : found.items),
    ];
  });

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      changeQuery("");
    }
  };

  return (
    <Dialog open={open()} onOpenChange={changeOpen}>
      <DialogTrigger class="button button-icon" aria-label="Search">
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.34-4.34" />
        </svg>
      </DialogTrigger>
      <DialogBackdrop class="palette-backdrop" />
      <DialogContent class="palette" initialFocus="[data-slot='command-input']">
        {/* Exclusive: the editor's page-wide Mod+S must not fire behind the palette. */}
        <HotkeysProvider scope={scope} exclusive>
          <DialogTitle class="palette-hidden">Search</DialogTitle>
          <Command
            query={query()}
            status={found.status}
            onQueryChange={changeQuery}
            onAction={(value) => {
              const command = commands().find((item) => item.value === value);
              changeOpen(false);
              command?.run();
            }}
          >
            <CommandInput
              class="palette-input"
              aria-label="Search"
              placeholder="Search dates or entries"
            />
            <CommandStatus class="palette-status">
              {(state) =>
                state.status === "error" ? (
                  <span class="palette-status-text">Search failed</span>
                ) : state.loading ? (
                  <span class="palette-status-text">Searching…</span>
                ) : (
                  <span class="palette-hidden">
                    {state.count} {state.count === 1 ? "result" : "results"}
                  </span>
                )
              }
            </CommandStatus>
            <CommandEmpty class="palette-empty">No results</CommandEmpty>
            <CommandList class="palette-list">
              <For each={commands()} keyed={(command) => command.value}>
                {(command: Accessor<PaletteCommand>) => (
                  <CommandItem
                    class="palette-item"
                    value={command().value}
                    label={command().label}
                    keywords={command().keywords}
                  >
                    {command().label}
                  </CommandItem>
                )}
              </For>
            </CommandList>
          </Command>
        </HotkeysProvider>
      </DialogContent>
    </Dialog>
  );
}
