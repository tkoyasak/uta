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
import { attrs, create } from "@stylexjs/stylex";
import { formatEntryDate, parseDateQuery, previousDay } from "../../../libraries/date";
import { buttons } from "../../../styles/buttons";
import { colors, radii, shadows } from "../../../styles/tokens.stylex";
import type { PaletteCommand } from "../palette";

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
      <DialogTrigger {...attrs(buttons.base, buttons.icon)} aria-label="Search">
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
      <DialogBackdrop {...attrs(styles.backdrop)} />
      <DialogContent {...attrs(styles.dialog)} initialFocus="[data-slot='command-input']">
        {/* Exclusive: the editor's page-wide Mod+S must not fire behind the palette. */}
        <HotkeysProvider scope={scope} exclusive>
          <DialogTitle {...attrs(styles.hidden)}>Search</DialogTitle>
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
              {...attrs(styles.input)}
              aria-label="Search"
              placeholder="Search dates or entries"
            />
            <CommandEmpty {...attrs(styles.empty)}>No results</CommandEmpty>
            <CommandList {...attrs(styles.list)}>
              <For each={commands()} keyed={(command) => command.value}>
                {(command: Accessor<PaletteCommand>) => (
                  <CommandItem
                    {...attrs(styles.item)}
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

const styles = create({
  backdrop: {
    inset: 0,
    backgroundColor: "rgb(0 0 0 / 30%)",
    position: "fixed",
  },
  dialog: {
    margin: 0,
    padding: 0,
    borderColor: colors.line,
    borderRadius: radii.card,
    borderStyle: "solid",
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: colors.surface,
    boxShadow: shadows.popup,
    color: colors.fg,
    position: "fixed",
    translate: "-50% 0",
    left: "50%",
    top: "calc(env(safe-area-inset-top) + 12px)",
    width: "min(480px, calc(100vw - 24px))",
  },
  // Present for the dialog's accessible name, not shown.
  hidden: {
    margin: -1,
    padding: 0,
    borderWidth: 0,
    overflow: "hidden",
    clipPath: "inset(50%)",
    position: "absolute",
    whiteSpace: "nowrap",
    height: 1,
    width: 1,
  },
  input: {
    font: "inherit",
    margin: 0,
    padding: 16,
    borderColor: colors.line,
    borderStyle: "solid",
    borderWidth: 0,
    outline: "none",
    backgroundColor: "transparent",
    boxSizing: "border-box",
    color: "inherit",
    // 16px or larger, or iOS Safari zooms the page when the field takes focus.
    fontSize: "max(16px, 1rem)",
    borderBottomWidth: 1,
    width: "100%",
  },
  empty: {
    padding: 16,
    color: colors.muted,
    display: { default: null, ":not([data-empty])": "none" },
  },
  list: {
    padding: 8,
    maxHeight: "min(50dvh, 320px)",
    overflowY: "auto",
  },
  item: {
    padding: 12,
    borderRadius: radii.control,
    overflow: "hidden",
    backgroundColor: { "[data-highlighted]": colors.line, default: null },
    cursor: "pointer",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});
