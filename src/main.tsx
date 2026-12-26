import { render } from "@solidjs/web";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import {
  createEffect,
  createMemo,
  createSignal,
  Errored,
  flush,
  lazy,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import { formatDay } from "../shared/date";
import { EntryEditor } from "./features/editor/EntryEditor";
import type { EditorHandle } from "./features/editor/EntryEditor";
import { Header } from "./Header";
import { startSession } from "./session";
import type { Session, Shown } from "./session";
import { followViewport } from "./viewport";
import "./global.css";
import "./page.css";

const CommandPalette = lazy(() => import("./features/palette/CommandPalette"));

function setTitle(day: string | undefined) {
  document.title = day === undefined ? "Uta" : `${formatDay(day)} · Uta`;
}

function App() {
  const [shown, setShown] = createSignal<Shown>();
  const [today, setToday] = createSignal<string>();
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [partsWanted, setPartsWanted] = createSignal(false);
  // Set once they exist, and never drawn.
  const page: { session?: Session; editor?: EditorHandle } = {};

  onSettled(() => {
    page.session = startSession(
      (next) => {
        setShown(next);
        if (next.state.kind !== "loading") {
          setToday(next.state.today);
        }
      },
      () => {},
    );
  });

  const loaded = createMemo(() => {
    const state = shown()?.state;
    return state === undefined || state.kind === "loading" ? undefined : state;
  });
  const opened = createMemo(() => (loaded() === undefined ? undefined : shown()?.entry));
  const date = createMemo(() => {
    const target = shown()?.target;
    return loaded()?.date ?? (target === "today" ? today() : target);
  });
  createEffect(date, setTitle);

  function ready(handle: EditorHandle) {
    page.editor = handle;
    // Not over a popup that the user opened while the entry was loading.
    if (!document.activeElement?.closest("[role=dialog]")) {
      handle.focus();
    }
    setPartsWanted(true);
  }

  function pick(day: string) {
    const known = today();
    if (known !== undefined && !page.session?.go(day, known)) {
      page.editor?.focus();
    }
  }

  const format = () => void page.editor?.format();

  const openPalette = () => {
    if (today() !== undefined) {
      setPaletteOpen(true);
      // Within the tap, or iOS opens the palette without a keyboard.
      flush();
    }
  };
  useShortcut("mod+k", openPalette);
  useShortcut("mod+s", format);
  onSettled(followViewport);

  const commands = [
    { label: "Go to today", run: () => pick(today() ?? "") },
    {
      label: "Format entry",
      shortcut: "mod+s",
      run() {
        page.editor?.focus();
        format();
      },
    },
  ];

  return (
    <>
      <Header
        date={date()}
        today={today()}
        withCalendar={partsWanted()}
        onPick={pick}
        onSearch={openPalette}
      />
      <main class="page">
        <div class="page-text">
          <Show when={opened()} keyed>
            {(entry) => (
              <EntryEditor
                body={loaded()?.body ?? ""}
                onEdit={(body) => entry.edit(body)}
                onComposing={(active) => entry.compose(active)}
                onReady={ready}
              />
            )}
          </Show>
        </div>
      </main>
      <Show when={partsWanted()}>
        <Errored fallback={null}>
          <Loading>
            <CommandPalette
              open={paletteOpen()}
              onOpenChange={(open) => setPaletteOpen(open)}
              today={today() ?? ""}
              commands={commands}
              onPick={pick}
            />
          </Loading>
        </Errored>
      </Show>
    </>
  );
}

// Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
// browser would then open its save dialog.
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
});

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("index.html has no #root");
}
render(() => <App />, root);
