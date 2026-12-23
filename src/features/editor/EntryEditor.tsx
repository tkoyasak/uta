import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createAlertDialogController,
} from "@ui-sdk/solid/alert-dialog";
import { Show, createSignal, onSettled } from "solid-js";
import { FetchError, fetch } from "void/client";
import type { SavedEntry } from "../../entities/entries/entries";
import { createAutosave } from "./autosave";
import { clearDraft, readDraft, shouldOfferRestore, writeDraft } from "./draft";
import type { EditorHandle } from "./MarkdownEditor";
import { MarkdownEditor } from "./MarkdownEditor";
import "./EntryEditor.css";

export interface EntryEditorProps {
  date: string;
  opened: SavedEntry | null;
  onReady: (editor: EditorHandle) => void;
}

export function EntryEditor(props: EntryEditorProps) {
  const [body, setBody] = createSignal(() => props.opened?.body ?? "");
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const restoreDialog = createAlertDialogController();
  let draftUnanswered = false;

  const autosave = createAutosave({
    initial: props.opened?.body ?? "",
    save: async (text) => {
      await fetch("/api/entries/[date]", {
        method: "PUT",
        params: { date: props.date },
        body: { body: text },
      });
    },
    onStatus: (next, error) => {
      if (next !== "error") {
        setSaveError(null);
      } else if (error instanceof FetchError && typeof error.data === "string") {
        // The Worker's own words, such as a refused date; FetchError's message is only method, URL and status.
        setSaveError(error.data);
      } else {
        setSaveError(error instanceof Error ? error.message : String(error));
      }
      // Not onSaved: "saved" also fires when the text is edited back to the server's body, where no save runs.
      // It fires from a flush with nothing typed too, so a draft the dialog still asks about must survive it.
      if (next === "saved" && !draftUnanswered) {
        clearDraft(props.date);
      }
    },
  });

  const edit = (text: string) => {
    setBody(text);
    writeDraft(props.date, text);
    autosave.change(text);
  };

  const flushWhenHidden = () => {
    if (document.visibilityState === "hidden") {
      void autosave.flush();
    }
  };

  onSettled(() => {
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      void autosave.flush();
    };
  });

  onSettled(() => {
    const draft = readDraft(props.date);
    if (!shouldOfferRestore(draft, props.opened)) {
      clearDraft(props.date);
      return;
    }
    draftUnanswered = true;
    const asking = new AbortController();
    void restoreDialog.open({ signal: asking.signal }).then((result) => {
      if (result.returnValue === "restore") {
        draftUnanswered = false;
        edit(draft.body);
      } else if (result.returnValue === "discard") {
        draftUnanswered = false;
        clearDraft(props.date);
      }
    });
    return () => asking.abort();
  });

  return (
    <>
      <Show when={saveError() !== null}>
        <p class="save-error" role="alert">
          Couldn't save: {saveError()}
        </p>
      </Show>
      <MarkdownEditor
        label="Entry"
        placeholder="What happened today?"
        value={body()}
        onValueChange={edit}
        onReady={props.onReady}
      />
      {/* Only the two answers close it, so the draft is cleared only on an explicit discard. */}
      <AlertDialog controller={restoreDialog} dismissible={false}>
        <AlertDialogBackdrop class="restore-backdrop" />
        <AlertDialogContent class="restore-dialog">
          <AlertDialogTitle class="restore-dialog-title">Unsaved draft</AlertDialogTitle>
          <AlertDialogDescription class="restore-dialog-description">
            Restore the draft you haven't saved?
          </AlertDialogDescription>
          <div class="restore-dialog-actions">
            <AlertDialogClose class="button-text" value="discard">
              Discard
            </AlertDialogClose>
            <AlertDialogClose class="button button-save" value="restore">
              Restore
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
