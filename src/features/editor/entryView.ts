import { Compartment, EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { bodyOf } from "../../entities/entries/document";
import type { Session } from "../../entities/entries/session";
import { todayIn } from "../../libraries/date";
import { arrived, boundTo, keepArrivedOutOfUndo } from "./binding";
import { Conversion } from "./conversion";
import { markdownEditor } from "./markdown";
import { autosave, patience } from "./saving";

interface Options {
  parent: HTMLElement;
  date: string;
  /** Whether typed text will be added to the end of a day that is not loaded. */
  onUnloaded: (unloaded: boolean) => void;
  /** The date is later than today, and there is no text to keep it open for. */
  onTooLate: () => void;
}

function send(): void {
  void autosave.send();
}

/** Shows one date in a CodeMirror editor. Returns the editor and what ends it. */
export function showEntry({ parent, date, onUnloaded, onTooLate }: Options) {
  const conversion = new Conversion(() => view.compositionStarted);
  const binding = new Compartment();
  const lock = new Compartment();
  const locked = EditorState.readOnly.of(true);
  let session: Session | undefined;
  let ended = false;
  /** Whether the body had its moment to arrive. */
  let waited = false;

  const view = new EditorView({ parent, state: stateOf("", locked, []) });

  const page = {
    whenIdle: conversion.whenIdle,
    loaded: (above: string, document: Parameters<typeof boundTo>[0]) => {
      if (ended) {
        return;
      }
      const { anchor, head } = view.state.selection.main;
      view.dispatch({
        changes: { from: 0, insert: above },
        selection: { anchor: anchor + above.length, head: head + above.length },
        effects: [binding.reconfigure(boundTo(document)), lock.reconfigure([])],
        annotations: arrived.of(true),
        scrollIntoView: true,
      });
      onUnloaded(false);
    },
  };

  void open();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", onVisibility);
  window.addEventListener("online", send);
  window.addEventListener("focus", send);
  return {
    view,
    end: () => {
      ended = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", onVisibility);
      window.removeEventListener("online", send);
      window.removeEventListener("focus", send);
      view.destroy();
      conversion.end();
    },
  };

  function stateOf(text: string, locking: Extension, bound: Extension): EditorState {
    return EditorState.create({
      doc: text,
      selection: { anchor: text.length },
      extensions: [
        markdownEditor,
        keepArrivedOutOfUndo,
        binding.of(bound),
        lock.of(locking),
        EditorView.updateListener.of((update) => {
          conversion.look();
          const byUser = !update.transactions.some((transaction) =>
            transaction.annotation(arrived),
          );
          if (session === undefined || !update.docChanged || !byUser) {
            return;
          }
          if (session.contents.kind === "addition") {
            session.typed(update.state.doc.toString());
          } else {
            session.edited();
          }
          autosave.changed();
        }),
      ],
    });
  }

  async function open(): Promise<void> {
    const opened = await autosave.openDate(date, page);
    if (!ended) {
      show(opened);
      await wait();
    }
  }

  function show(next: Session): void {
    session = next;
    waited = false;
    const { contents } = next;
    view.setState(
      contents.kind === "addition"
        ? stateOf(contents.text, locked, [])
        : stateOf(bodyOf(contents.document).toString(), [], boundTo(contents.document)),
    );
    view.focus();
    onUnloaded(false);
  }

  /** Gives the body a moment to arrive before the user may type without it. */
  async function wait(): Promise<void> {
    await Promise.race([autosave.settled(), patience(date)]);
    if (ended || session === undefined || !mayType(session)) {
      return;
    }
    waited = true;
    if (session.contents.kind === "edits") {
      return;
    }
    // Also before onTooLate: it may end on this same date, and the editor must not stay locked then.
    unlock();
    onUnloaded(true);
    if (!session.unsent && (session.wasRefused || date > todayIn())) {
      onTooLate();
    }
  }

  function unlock(): void {
    view.dispatch({ effects: lock.reconfigure([]) });
  }

  function leave(): void {
    if (session?.contents.kind === "addition") {
      // Another tab may take the text over, and typing on would then be lost.
      view.dispatch({ effects: lock.reconfigure(locked) });
    }
    autosave.leave();
  }

  function onVisibility(): void {
    if (document.visibilityState === "hidden") {
      leave();
    } else if (autosave.isAway) {
      void comeBack();
    }
  }

  async function comeBack(): Promise<void> {
    const other = await autosave.comeBack();
    if (ended) {
      return;
    }
    if (other !== undefined) {
      show(other);
    }
    if (!waited) {
      await wait();
    } else if (session !== undefined && mayType(session)) {
      unlock();
    }
  }
}

/** While another tab may take an addition over, more text typed here would be lost. */
const mayType = (session: Session): boolean => session.contents.kind === "edits" || session.isHeld;
