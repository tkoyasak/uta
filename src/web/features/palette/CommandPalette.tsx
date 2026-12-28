import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@ui-sdk/solid/command";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/solid/dialog";
import { createEffect, createSignal, flush, For, onSettled, Show } from "solid-js";
import { formatDay } from "../../../lib/date";
import { searchEntries } from "../../entries/api";
import { emphasize } from "./emphasis";
import { readDate } from "./read-date";
import { createSearch, NO_SEARCH } from "./search";
import type { Results } from "./search";
import "./palette.css";

interface PaletteCommand {
  label: string;
  shortcut?: string;
  run(): void;
}

export default function CommandPalette(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  commands: Array<PaletteCommand>;
  onPick: (date: string) => void;
  /** The palette has loaded, and shows itself from now on when `open` says so. */
  onReady: () => void;
}) {
  const [typed, setTyped] = createSignal("");
  const [composing, setComposing] = createSignal(false);
  const [results, setResults] = createSignal<Results>(NO_SEARCH);
  const search = createSearch(
    (text, before, signal) => searchEntries(text, before, signal),
    setResults,
  );
  onSettled(() => {
    props.onReady();
    return search.stop;
  });
  createEffect(
    () => props.open,
    (open) => {
      if (!open) {
        setTyped("");
        setComposing(false);
        search.setText("");
      }
    },
  );

  const type = (text: string, converting: boolean) => {
    setTyped(text);
    setComposing(converting);
    // While converting, the input shows text that is not final: nothing found for an older one stays.
    search.setText(converting ? "" : text);
  };

  const commands = () => {
    const wanted = typed().trim().toLowerCase();
    return composing()
      ? []
      : props.commands.filter(({ label }) => label.toLowerCase().includes(wanted));
  };
  const date = () => (composing() ? undefined : readDate(typed(), props.today));

  const status = () => {
    switch (results().status) {
      case "searching":
        return "Searching…";
      case "retrying":
        return "Search failed. Trying again…";
      case "done":
        return results().matches.length === 0 ? "No entries contain this text." : "";
      default:
        return "";
    }
  };

  const act = (value: string) => {
    const at = value.indexOf(":");
    const kind = value.slice(0, at);
    const name = value.slice(at + 1);
    const command = props.commands.find(({ label }) => label === name);
    props.onOpenChange(false);
    // Closing gives focus back to where it was. That must be over before the command moves it.
    flush();
    if (kind === "command") {
      command?.run();
    } else {
      props.onPick(name);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
      <DialogBackdrop class="palette-backdrop" />
      <DialogContent
        class="palette"
        // Without this, a touch opens the dialog with no keyboard.
        initialFocus=".palette-input"
      >
        <DialogTitle class="palette-title">Search</DialogTitle>
        <Command
          class="palette-command"
          filter={false}
          loop={false}
          status={
            results().status === "searching" || results().status === "retrying" ? "loading" : "idle"
          }
          onQueryChange={(text, details) => type(text, details.composing ?? false)}
          onAction={act}
          onLoadMore={() => search.loadMore()}
          announcement={() => null}
        >
          <div class="palette-bar">
            <CommandInput
              class="palette-input"
              aria-label="Search entries, dates and commands"
              placeholder="Search or type a date"
              maxlength={200}
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              enterkeyhint="go"
            />
            <DialogClose class="palette-close">Cancel</DialogClose>
          </div>
          <CommandList class="palette-list">
            <For each={commands()}>
              {(command) => (
                <CommandItem class="palette-item" value={`command:${command.label}`}>
                  <span>{command.label}</span>
                  <Show when={command.shortcut}>
                    {(shortcut) => (
                      <CommandShortcut class="palette-shortcut" shortcut={shortcut()} />
                    )}
                  </Show>
                </CommandItem>
              )}
            </For>
            <Show when={date()}>
              {(day) => (
                <CommandItem class="palette-item" value={`date:${day()}`}>
                  Go to {formatDay(day())}
                </CommandItem>
              )}
            </Show>
            <For each={results().matches}>
              {(match) => (
                <CommandItem class="palette-item palette-match" value={`match:${match.date}`}>
                  <span class="palette-date">{formatDay(match.date)}</span>
                  <span class="palette-snippet">
                    <For each={emphasize(match.snippet, typed())}>
                      {(piece) => (piece.match ? <mark>{piece.text}</mark> : <>{piece.text}</>)}
                    </For>
                  </span>
                </CommandItem>
              )}
            </For>
          </CommandList>
          <div class="palette-status" role="status">
            {status()}
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
