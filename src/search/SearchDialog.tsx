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
import {
  createDeferred,
  createEffect,
  createMemo,
  createSignal,
  flush,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { findEntries } from "../calls/functions";
import { formatIsoDate, todayInTokyo } from "../shared/date";
import { emphasize } from "./emphasis";
import { NO_SEARCH, search } from "./search";
import type { Results } from "./search";
import { typedDate } from "./typed-date";
import "./search.css";

interface SearchCommand {
  label: string;
  shortcut?: string;
  run(): void;
}

const STATUS = {
  idle: "",
  searching: "Searching…",
  retrying: "Search failed. Trying again…",
  done: "",
};

export function SearchDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: string | undefined;
  commands: Array<SearchCommand>;
  onPick: (date: string) => void;
}) {
  const [typed, setTyped] = createSignal("");
  // Not read during a conversion: the text is not final. Not left as it was either: what is listed
  // would belong to an older text.
  const [composing, setComposing] = createSignal(false);
  const [chosen, setChosen] = createSignal(false);
  const text = createMemo(() => (composing() ? "" : typed()));
  let wantMore: (() => void) | undefined;

  const results = createDeferred<Results>(
    () => {
      const searched = text();
      if (searched === "") {
        return NO_SEARCH;
      }
      const superseded = new AbortController();
      onCleanup(() => superseded.abort());
      return search(
        (before, signal) => findEntries({ data: { text: searched, before }, signal }),
        (signal) =>
          new Promise((resolve, reject) => {
            wantMore = resolve;
            signal.addEventListener("abort", () => reject(signal.reason));
          }),
        superseded.signal,
      );
    },
    { loadingValue: NO_SEARCH },
  );
  const status = () =>
    results().status === "done" && results().matches.length === 0
      ? "No entries contain this text."
      : STATUS[results().status];

  const commands = createMemo(() => {
    const wanted = typed().trim().toLowerCase();
    return composing()
      ? []
      : props.commands.filter(({ label }) => label.toLowerCase().includes(wanted));
  });
  const date = createMemo(() => typedDate(text(), todayInTokyo()));

  createEffect(
    () => props.open,
    (open) => {
      if (open) {
        setChosen(false);
      } else {
        setTyped("");
        setComposing(false);
      }
    },
  );

  function act(value: string) {
    const command = props.commands.find(({ label }) => label === value);
    // Not left to the dialog: it gives the focus back a moment after closing, over what the action
    // focused.
    setChosen(true);
    props.onOpenChange(false);
    flush();
    if (command === undefined) {
      props.onPick(value.slice(value.indexOf(":") + 1));
    } else {
      command.run();
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
      <DialogBackdrop class="search-backdrop" />
      <DialogContent
        class="search"
        // Not the default: after a touch, the dialog would open without a keyboard.
        initialFocus=".search-input"
        finalFocus={props.finalFocus ?? (chosen() ? "none" : "trigger")}
      >
        <DialogTitle class="visually-hidden">Search</DialogTitle>
        <Command
          class="search-command"
          filter={false}
          loop={false}
          status={/ing$/.test(results().status) ? "loading" : "idle"}
          onQueryChange={(next, details) => {
            setTyped(next);
            setComposing(details.composing ?? false);
          }}
          onAction={act}
          onLoadMore={() => wantMore?.()}
          announcement={() => null}
        >
          <div class="search-bar">
            <CommandInput
              class="search-input"
              aria-label="Search entries, dates and commands"
              placeholder="Search or type a date"
              maxlength={200}
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              enterkeyhint="go"
            />
            <DialogClose class="search-close">Cancel</DialogClose>
          </div>
          <CommandList class="search-list">
            <For each={commands()}>
              {(command) => (
                <CommandItem class="search-item" value={command.label}>
                  <span>{command.label}</span>
                  <Show when={command.shortcut}>
                    {(shortcut) => <CommandShortcut class="search-hint" shortcut={shortcut()} />}
                  </Show>
                </CommandItem>
              )}
            </For>
            <Show when={date()}>
              {(day) => (
                <CommandItem class="search-item" value={`date:${day()}`}>
                  Go to {formatIsoDate(day())}
                </CommandItem>
              )}
            </Show>
            <For each={results().matches}>
              {(match) => (
                <CommandItem class="search-item search-match" value={`match:${match.date}`}>
                  <span class="search-date">{formatIsoDate(match.date)}</span>
                  <span class="search-snippet" lang="ja">
                    <For each={emphasize(match.snippet, text())}>
                      {(part) => (part.isMatch ? <mark>{part.text}</mark> : <>{part.text}</>)}
                    </For>
                  </span>
                </CommandItem>
              )}
            </For>
          </CommandList>
          <div class="search-status" role="status">
            {status()}
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
