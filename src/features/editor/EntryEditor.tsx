import { createSignal, onSettled } from "solid-js";
import { Doc } from "yjs";
import { BODY_TEXT } from "../../entities/entries/entries";
import { attachEntryDocument } from "./entryDocument";
import type { EditorHandle } from "./MarkdownEditor";
import { MarkdownEditor } from "./MarkdownEditor";

export interface EntryEditorProps {
  date: string;
  hasEntry: boolean;
  onReady: (editor: EditorHandle) => void;
}

export function EntryEditor(props: EntryEditorProps) {
  const doc = new Doc();
  const [editable, setEditable] = createSignal(false);

  onSettled(() => attachEntryDocument(props.date, doc, props.hasEntry, () => setEditable(true)));

  return (
    <MarkdownEditor
      label="Entry"
      placeholder="What happened today?"
      text={doc.getText(BODY_TEXT)}
      editable={editable()}
      onReady={props.onReady}
    />
  );
}
