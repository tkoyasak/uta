import { useNavigate } from "@tanstack/solid-router";
import { HotkeysProvider, createHotkey } from "@tanstack/solid-hotkeys";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/solid/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { For, createDeferred, createMemo, createSignal, createUniqueId } from "solid-js";
import type { Accessor } from "solid-js";
import { formatEntryDate, parseDateQuery, previousDay } from "../../../libraries/date";
import type { PaletteCommand } from "../palette";
import "./CommandPalette.css";

interface Props {
  today: string;
  /** Rows from other features, listed after the date rows and before "Go to today". */
  commands?: Array<PaletteCommand>;
  /** Rows for a typed query, listed last. Called once typing pauses; a failure lists nothing. */
  search?: (query: string) => Promise<Array<PaletteCommand>>;
}

const SEARCH_DELAY_MS = 200;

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

  // Each keystroke re-runs this compute, which drops the previous one: the pause is the debounce and
  // an older response can never replace a newer one. The last rows stay until the next ones land.
  const found = createDeferred<Array<PaletteCommand>>(() => {
    const text = query().trim();
    if (text === "" || props.search === undefined) {
      return [];
    }
    const search = props.search;
    return (async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, SEARCH_DELAY_MS);
      });
      return search(text).catch(() => []);
    })();
  });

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
      ...found(),
    ];
  });

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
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
          <DialogTitle class="palette-title">Search</DialogTitle>
          <Command
            query={query()}
            onQueryChange={setQuery}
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
