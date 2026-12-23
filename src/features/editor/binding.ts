import { Annotation, EditorState, Transaction } from "@codemirror/state";
import type { ChangeSet, Extension, Text } from "@codemirror/state";
import { ViewPlugin } from "@codemirror/view";
import type { PluginValue, ViewUpdate, EditorView } from "@codemirror/view";
import { transact } from "yjs";
import type { Doc, Transaction as YTransaction, YTextEvent } from "yjs";
import { bodyOf } from "../../entities/entries/document";

type Body = ReturnType<typeof bodyOf>;

/** Marks text that did not come from the user in this editor. */
export const arrived = Annotation.define<true>();

/**
 * Without this, undo would take back text that came from the server. It belongs in the editor from the start: added
 * together with the binding, it would miss the change that brings the body.
 */
export const keepArrivedOutOfUndo = EditorState.transactionExtender.of((transaction) =>
  transaction.annotation(arrived) ? { annotations: Transaction.addToHistory.of(false) } : null,
);

const splitsCharacter = (text: Text, at: number): boolean =>
  at > 0 &&
  at < text.length &&
  /^[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(text.sliceString(at - 1, at + 1));

/**
 * Passes the user's changes on, widened to whole characters. Changing 𠮷 to 𠮟 replaces only the second of its two
 * UTF-16 units, and Yjs stores two U+FFFD for a character that an edit splits.
 */
export function passOn(before: Text, changes: ChangeSet, after: Text, body: Body): void {
  const edits: Array<{ from: number; to: number; fromAfter: number; toAfter: number }> = [];
  changes.iterChanges((from, to, fromAfter, toAfter) => {
    const left = splitsCharacter(before, from) ? 1 : 0;
    const right = splitsCharacter(before, to) ? 1 : 0;
    const last = edits.at(-1);
    if (last !== undefined && from - left < last.to) {
      last.to = to + right;
      last.toAfter = toAfter + right;
      return;
    }
    edits.push({
      from: from - left,
      to: to + right,
      fromAfter: fromAfter - left,
      toAfter: toAfter + right,
    });
  });
  // From the end, so that an edit does not move the places of the next ones.
  for (const { from, to, fromAfter, toAfter } of edits.toReversed()) {
    if (to > from) {
      body.delete(from, to - from);
    }
    if (toAfter > fromAfter) {
      body.insert(from, after.sliceString(fromAfter, toAfter, "\n"));
    }
  }
}

class Binding implements PluginValue {
  private readonly view: EditorView;
  private readonly document: Doc;

  constructor(view: EditorView, document: Doc) {
    this.view = view;
    this.document = document;
    bodyOf(document).observe(this.show);
  }

  update(update: ViewUpdate): void {
    const byUser = !update.transactions.some((transaction) => transaction.annotation(arrived));
    if (update.docChanged && byUser) {
      transact(
        this.document,
        () =>
          passOn(update.startState.doc, update.changes, update.state.doc, bodyOf(this.document)),
        this,
      );
    }
  }

  destroy(): void {
    bodyOf(this.document).unobserve(this.show);
  }

  private readonly show = (event: YTextEvent, transaction: YTransaction): void => {
    if (transaction.origin === this) {
      return;
    }
    const changes: Array<{ from: number; to?: number; insert?: string }> = [];
    let at = 0;
    for (const { insert, delete: gone, retain } of event.delta) {
      if (typeof insert === "string") {
        changes.push({ from: at, insert });
      }
      if (gone !== undefined) {
        changes.push({ from: at, to: at + gone });
      }
      at += (gone ?? 0) + (retain ?? 0);
    }
    this.view.dispatch({ changes, annotations: arrived.of(true) });
  };
}

/** Keeps the editor and the document the same. Both must hold the same text when it is added. */
export const boundTo = (document: Doc): Extension =>
  ViewPlugin.define((view) => new Binding(view, document));
