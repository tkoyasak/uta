import { render } from "@solidjs/web";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createEffect, createSignal, Errored, flush, Loading, onSettled, Show } from "solid-js";
import { formatDay } from "../shared/date";
import { OtherText, OwnText } from "./Conflict";
import { EntryEditor } from "./features/editor/EntryEditor";
import type { EditorHandle } from "./features/editor/EntryEditor";
import { createFormatting } from "./formatting";
import { Header } from "./Header";
import { Notice, Waiting } from "./Notices";
import "./old-app";
import { CommandPalette, loadParts } from "./parts";
import { createView } from "./view";
import { followViewport } from "./viewport";
import "./global.css";
import "./page.css";

function setTitle(day: string | undefined) {
  document.title = day === undefined ? "Uta" : `${formatDay(day)} · Uta`;
}

/** Brings the choice between the two texts into sight. */
function showConflict() {
  // The focus leaves the editor, which closes the keyboard that could cover the choice.
  document.querySelector<HTMLElement>(".conflict-note")?.focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

// The editor takes the focus with it when it goes, and WebKit then has nowhere to Tab on from.
const focusDate = () => document.querySelector<HTMLElement>(".bar-date button")?.focus();

function App() {
  const view = createView();
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [partsWanted, setPartsWanted] = createSignal(false);
  // Set once it exists, and never drawn.
  const page: { editor?: EditorHandle } = {};

  const formatting = createFormatting(() => page.editor);

  createEffect(view.date, setTitle);
  // For Back and Forward, which do not go through `pick`.
  createEffect(view.opened, (entry, previous) => {
    if (entry === undefined && previous !== undefined && document.activeElement === document.body) {
      focusDate();
    }
  });
  function ready(handle: EditorHandle) {
    page.editor = handle;
    // Not over a popup that the user opened while the entry was loading.
    if (!document.activeElement?.closest("[role=dialog]")) {
      handle.focus();
    }
    setPartsWanted(true);
    // A part that fails to load is heard by the watch for a new version, which view.ts starts.
    loadParts().catch(() => {});
  }

  function pick(day: string) {
    if (view.go(day)) {
      focusDate();
    } else {
      page.editor?.focus();
    }
  }

  const openPalette = () => {
    if (view.today() !== undefined) {
      setPaletteOpen(true);
      // Within the tap, or iOS opens the palette without a keyboard.
      flush();
    }
  };
  useShortcut("mod+k", openPalette);
  useShortcut("mod+s", formatting.run);
  onSettled(followViewport);

  /** Ends the conflict of the open date. */
  function settle(choice: "replaceServer" | "loadServer") {
    view.opened()?.[choice]();
    page.editor?.focus();
  }

  const commands = [
    { label: "Go to today", run: () => pick(view.today() ?? "") },
    {
      label: "Format entry",
      shortcut: "mod+s",
      run() {
        page.editor?.focus();
        formatting.run();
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
          conflict={view.conflict() !== undefined}
          onShowConflict={showConflict}
          late={view.late()}
          formatFailed={formatting.failed()}
          conflicts={view.conflicts()}
          today={view.today()}
          onPick={pick}
        />
      </Header>
      <main class={["page", { "page-conflict": view.conflict() !== undefined }]}>
        <Show when={view.opened() === undefined}>
          <Waiting failed={view.loadFailed()} />
        </Show>
        <Show when={view.conflict()}>
          {(conflict) => (
            <OtherText
              own={conflict().body}
              other={conflict().serverBody}
              onUse={() => settle("loadServer")}
            />
          )}
        </Show>
        <div class="page-text">
          <Show when={view.conflict()}>
            <OwnText onKeep={() => settle("replaceServer")} />
          </Show>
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
