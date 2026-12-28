import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createEffect, createSignal, Errored, flush, Loading, Show } from "solid-js";
import { formatDay } from "../lib/date";
import { OtherText, OwnText } from "./features/conflict/Conflict";
import { EntryEditor } from "./features/editor/EntryEditor";
import type { EditorHandle } from "./features/editor/EntryEditor";
import { createFormatting } from "./formatting";
import { createOpenWhenLoaded } from "./open-when-loaded";
import { Header } from "./Header";
import { Notice, Waiting } from "./Notices";
import { CommandPalette, loadParts } from "./parts";
import { createView } from "./session/view";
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

export function App() {
  const view = createView();
  const palette = createOpenWhenLoaded();
  const [paletteLoaded, setPaletteLoaded] = createSignal(false);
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
    // Not on the first tap: iOS shows the keyboard only for a focus that moves within the tap.
    setPartsWanted(true);
    loadParts();
  }

  /** Goes to a date, or to "today", whichever day that is by now. */
  function pick(target: string) {
    if (view.go(target)) {
      focusDate();
    } else {
      page.editor?.focus();
    }
  }

  const openPalette = () => {
    if (view.today() === undefined) {
      return;
    }
    if (paletteLoaded()) {
      setPaletteOpen(true);
      // Within the tap, or iOS opens the palette without a keyboard.
      flush();
    } else {
      palette.ask();
    }
  };
  function paletteReady() {
    setPaletteLoaded(true);
    setPaletteOpen(palette.asked());
  }
  useShortcut("mod+k", openPalette);
  useShortcut("mod+s", formatting.run);

  /** Ends the conflict of the open date. */
  function settle(choice: "replaceServer" | "loadServer") {
    view.opened()?.[choice]();
    page.editor?.focus();
  }

  const commands = [
    { label: "Go to today", run: () => pick("today") },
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
        searchAsked={palette.asked() && !paletteLoaded()}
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
              onReady={paletteReady}
              onPick={pick}
            />
          </Loading>
        </Errored>
      </Show>
    </>
  );
}
