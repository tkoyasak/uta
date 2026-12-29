import { ClientOnly, Outlet } from "@tanstack/solid-router";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createEffect, createSignal, flush, onSettled, Show } from "solid-js";
import { SearchDialog } from "../search/SearchDialog";
import { Header } from "./Header";
import { createSession, SessionContext } from "./session";
import "./app.css";

const FORMAT_NOTICE = 6000;

function keepFromSaveDialog(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
}

export function App() {
  const session = createSession();
  const [searching, setSearching] = createSignal(false);
  const [formatFailed, setFormatFailed] = createSignal(false);

  function pick(target: string) {
    if (!session.go(target)) {
      session.editor.current?.focus();
    }
  }

  function openSearch() {
    if (session.today() !== undefined) {
      setSearching(true);
      // Not left to the next update: outside of the tap, iOS opens the dialog without a keyboard.
      flush();
    }
  }

  function format() {
    session.editor.current?.format().then(
      () => setFormatFailed(false),
      () => setFormatFailed(true),
    );
  }

  createEffect(formatFailed, (failed) => {
    if (!failed) {
      return undefined;
    }
    const timer = setTimeout(() => setFormatFailed(false), FORMAT_NOTICE);
    return () => clearTimeout(timer);
  });

  // Not left to the browser: the editor takes the focus with it when it goes, and WebKit then has
  // nowhere to Tab on from.
  createEffect(session.opened, (now, previous) => {
    if (now === undefined && previous !== undefined && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(".calendar-trigger")?.focus();
    }
  });

  useShortcut("mod+k", openSearch);
  useShortcut("mod+s", format);
  // Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
  // browser would then open its save dialog.
  onSettled(() => {
    addEventListener("keydown", keepFromSaveDialog);
    return () => removeEventListener("keydown", keepFromSaveDialog);
  });

  const commands = [
    { label: "Go to today", run: () => pick("today") },
    {
      label: "Format entry",
      shortcut: "mod+s",
      run() {
        session.editor.current?.focus();
        format();
      },
    },
  ];

  return (
    <SessionContext value={session}>
      <Header onPick={pick} onSearch={openSearch} formatFailed={formatFailed()} />
      <main class="page">
        <Outlet />
      </main>
      <ClientOnly>
        <Show when={session.today()}>
          {(today) => (
            <SearchDialog
              open={searching()}
              onOpenChange={(open) => setSearching(open)}
              today={today()}
              commands={commands}
              onPick={pick}
            />
          )}
        </Show>
      </ClientOnly>
    </SessionContext>
  );
}
