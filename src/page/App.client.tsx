import { useNavigate, useRouteContext } from "@tanstack/solid-router";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createEffect, createMemo, createSignal, flush, onSettled, untrack } from "solid-js";
import type { EditorHandle } from "../editor/Editor";
import { todayInTokyo } from "../lib/date";
import { createDesk } from "../saving/desk";
import { createDevice } from "../saving/device";
import { SearchDialog } from "../search/SearchDialog";
import { Entry } from "./Entry";
import { createFormatting } from "./formatting";
import { Header } from "./Header";
import { watchPresence } from "./presence";
import { reloadWhenOutdated } from "./reload";
import "./app.css";

function keepFromSaveDialog(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
}

export function App() {
  const context = useRouteContext({ from: "/{-$date}" });
  const navigate = useNavigate();
  const dateInAddress = createMemo(() => context().date);
  const desk = createDesk(createDevice(), untrack(dateInAddress), () => setView(desk.view()));
  const [view, setView] = createSignal(desk.view());
  const [searchOpen, setSearchOpen] = createSignal(false);
  const [isTyping, setTyping] = createSignal(false);
  const editor = { current: undefined as EditorHandle | undefined };
  const { format, formatFailed } = createFormatting(editor);

  function ready(handle: EditorHandle) {
    editor.current = handle;
    // Not over a popup that was opened while the entry was loading.
    if (!document.activeElement?.closest("[role=dialog]")) {
      handle.focus();
    }
    return () => {
      editor.current = undefined;
    };
  }

  function pick(date: string) {
    if (date === view().date) {
      editor.current?.focus();
    } else {
      const address = date === todayInTokyo() ? undefined : date;
      void navigate({ to: "/{-$date}", params: { date: address } });
    }
  }

  function openSearch() {
    setSearchOpen(true);
    // Not left to the next update: outside of the tap, iOS opens the dialog without a keyboard.
    flush();
  }

  createEffect(dateInAddress, (date) => {
    if (date !== desk.view().date) {
      desk.go(date);
      setTyping(false);
    }
  });

  const isLoading = createMemo(() => view().state === "loading");
  // Not left to the browser: the editor takes the focus with it when it goes, and WebKit then has
  // nowhere to Tab on from.
  createEffect(isLoading, (loading, wasLoading) => {
    if (loading && wasLoading === false && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(".calendar-trigger")?.focus();
    }
  });

  onSettled(() => {
    const closing = new AbortController();
    const { signal } = closing;
    watchPresence({ left: () => desk.leave(), returned: () => desk.sync() }, signal);
    reloadWhenOutdated(() => desk.mayEnd(), signal);
    // Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
    // browser would then open its save dialog.
    addEventListener("keydown", keepFromSaveDialog, { signal });
    addEventListener("pointermove", () => setTyping(false), { signal });
    desk.sync();
    return () => closing.abort();
  });

  useShortcut("mod+k", openSearch);
  useShortcut("mod+s", format);

  const commands = [
    { label: "Go to today", run: () => pick(todayInTokyo()) },
    {
      label: "Format entry",
      shortcut: "mod+s",
      run() {
        editor.current?.focus();
        format();
      },
    },
  ];

  return (
    <>
      <Header
        view={view()}
        formatFailed={formatFailed()}
        isTyping={isTyping()}
        onPick={pick}
        onSearch={openSearch}
      />
      <main class="page">
        <Entry
          view={view()}
          onReady={ready}
          onChosen={() => editor.current?.focus()}
          onType={() => setTyping(true)}
        />
      </main>
      <SearchDialog
        open={searchOpen()}
        onOpenChange={(open) => setSearchOpen(open)}
        finalFocus={isLoading() ? ".calendar-trigger" : undefined}
        commands={commands}
        onPick={pick}
      />
    </>
  );
}
