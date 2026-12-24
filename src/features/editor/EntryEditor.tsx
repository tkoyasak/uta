import { useHotkey } from "@tanstack/react-hotkeys";
import type { EditorView } from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
import type { Ref } from "react";
import { showEntry } from "./entryView";
import { preloadFormatter } from "./format";
import { format } from "./markdown";
import { troubles } from "../../entries/saving";
import "./EntryEditor.css";

export interface EditorHandle {
  format: () => void;
}

interface Props {
  ref: Ref<EditorHandle>;
  date: string;
  onTooLate: () => void;
}

/** Give it the date as its key: it opens one date for as long as it is on the page. */
export function EntryEditor({ ref, date, onTooLate }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const tooLate = useRef(onTooLate);
  const [unloaded, setUnloaded] = useState(false);
  const { unsendable, unstored } = useSyncExternalStore(troubles.subscribe, troubles.current);

  useEffect(() => {
    tooLate.current = onTooLate;
  }, [onTooLate]);

  useEffect(() => {
    if (host.current === null) {
      return undefined;
    }
    preloadFormatter();
    const entry = showEntry({
      parent: host.current,
      date,
      onUnloaded: setUnloaded,
      onTooLate: () => tooLate.current(),
    });
    view.current = entry.view;
    return entry.end;
  }, [date]);

  // Page-wide rather than a CodeMirror keymap, so Mod-s outside the editor formats too instead of
  // opening the browser's save-page dialog. Saving is automatic, so the shortcut is free.
  useHotkey("Mod+S", formatEntry);
  useImperativeHandle(ref, () => ({ format: formatEntry }));

  function formatEntry(): void {
    if (view.current !== undefined) {
      void format(view.current);
    }
  }

  return (
    <>
      {unsendable && (
        <p className="entry-message" role="alert">
          Some text has not been sent yet. If this message stays, reopen the app.
        </p>
      )}
      {unstored && (
        <p className="entry-message" role="alert">
          This device cannot keep your text. Closing the app before the text is sent loses it.
        </p>
      )}
      {unloaded && (
        <p className="entry-message" role="status">
          This day could not be loaded. What you write here will be added to its end.
        </p>
      )}
      <div ref={host} className="entry-editor" />
    </>
  );
}
