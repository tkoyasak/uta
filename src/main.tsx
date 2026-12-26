import { render } from "@solidjs/web";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import {
  createEffect,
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
import { Notice, Waiting } from "./Notices";
import { createView } from "./view";
import { followViewport } from "./viewport";
import "./global.css";
import "./page.css";

const CommandPalette = lazy(() => import("./features/palette/CommandPalette"));

const FORMAT_NOTICE = 6000;

function setTitle(day: string | undefined) {
  document.title = day === undefined ? "Uta" : `${formatDay(day)} · Uta`;
}

function App() {
  const view = createView();
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [partsWanted, setPartsWanted] = createSignal(false);
  const [formatFailed, setFormatFailed] = createSignal(false);
  // Set once it exists, and never drawn.
  const page: { editor?: EditorHandle } = {};

  createEffect(view.date, setTitle);
  createEffect(formatFailed, (failed) => {
    if (!failed) {
      return undefined;
    }
    const timer = setTimeout(() => setFormatFailed(false), FORMAT_NOTICE);
    return () => clearTimeout(timer);
  });

  function ready(handle: EditorHandle) {
    page.editor = handle;
    // Not over a popup that the user opened while the entry was loading.
    if (!document.activeElement?.closest("[role=dialog]")) {
      handle.focus();
    }
    setPartsWanted(true);
  }

  function pick(day: string) {
    if (!view.go(day)) {
      page.editor?.focus();
    }
  }

  async function formatEntry() {
    try {
      await page.editor?.format();
      setFormatFailed(false);
    } catch {
      setFormatFailed(true);
    }
  }
  const format = () => void formatEntry();

  const openPalette = () => {
    if (view.today() !== undefined) {
      setPaletteOpen(true);
      // Within the tap, or iOS opens the palette without a keyboard.
      flush();
    }
  };
  useShortcut("mod+k", openPalette);
  useShortcut("mod+s", format);
  onSettled(followViewport);

  const commands = [
    { label: "Go to today", run: () => pick(view.today() ?? "") },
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
        date={view.date()}
        today={view.today()}
        withCalendar={partsWanted()}
        onPick={pick}
        onSearch={openPalette}
      >
        <Notice
          late={view.late()}
          formatFailed={formatFailed()}
          conflicts={view.conflicts()}
          today={view.today()}
          onPick={pick}
        />
      </Header>
      <main class="page">
        <Show when={view.opened() === undefined}>
          <Waiting failed={view.loadFailed()} />
        </Show>
        <div class="page-text">
          <Show when={view.opened()} keyed>
            {(entry) => (
              <EntryEditor
                body={view.loaded()?.body ?? ""}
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
              today={view.today() ?? ""}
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
