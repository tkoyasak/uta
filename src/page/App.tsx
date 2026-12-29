import { ClientOnly, Outlet } from "@tanstack/solid-router";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createEffect, createSignal, flush, onSettled, Show } from "solid-js";
import { focusCalendarTrigger } from "../calendar/focus";
import { SearchDialog } from "../search/SearchDialog";
import { Header } from "./Header";
import { createSession, SessionContext } from "./session";
import "./app.css";

function keepFromSaveDialog(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
}

export function App() {
  const session = createSession();
  const [searchOpen, setSearchOpen] = createSignal(false);

  function pick(target: string) {
    if (!session.go(target)) {
      session.editor.current?.focus();
    }
  }

  function openSearch() {
    if (session.today() !== undefined) {
      setSearchOpen(true);
      // Not left to the next update: outside of the tap, iOS opens the dialog without a keyboard.
      flush();
    }
  }

  // Not left to the browser: the editor takes the focus with it when it goes, and WebKit then has
  // nowhere to Tab on from.
  createEffect(session.opened, (now, previous) => {
    if (now === undefined && previous !== undefined && document.activeElement === document.body) {
      focusCalendarTrigger();
    }
  });

  useShortcut("mod+k", openSearch);
  useShortcut("mod+s", session.format);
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
        session.format();
      },
    },
  ];

  return (
    <SessionContext value={session}>
      <Header onPick={pick} onSearch={openSearch} />
      <main class="page">
        <Outlet />
      </main>
      <ClientOnly>
        <Show when={session.today()}>
          {(today) => (
            <SearchDialog
              open={searchOpen()}
              onOpenChange={(open) => setSearchOpen(open)}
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
