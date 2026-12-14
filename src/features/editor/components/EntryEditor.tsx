import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createAlertDialogController,
} from "@ui-sdk/solid/alert-dialog";
import { useServerFn } from "@tanstack/solid-start";
import { Show, createSignal, onSettled } from "solid-js";
import { attrs, create } from "@stylexjs/stylex";
import { buttons } from "../../../styles/buttons";
import { colors, radii, shadows } from "../../../styles/tokens.stylex";
import { saveEntryBody } from "../../../entities/entries/entries.functions";
import type { SavedEntry } from "../../../entities/entries/entries";
import type { Autosave } from "../autosave";
import { createAutosave } from "../autosave";
import { clearDraft, readDraft, shouldOfferRestore, writeDraft } from "../draft";
import type { EditorHandle } from "./MarkdownEditor";
import { MarkdownEditor } from "./MarkdownEditor";

export interface EntryEditorProps {
  date: string;
  opened: SavedEntry | null;
  onReady: (editor: EditorHandle) => void;
}

export function EntryEditor(props: EntryEditorProps) {
  const [body, setBody] = createSignal(() => props.opened?.body ?? "");
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const restoreDialog = createAlertDialogController();
  const saveEntryBodyFn = useServerFn(saveEntryBody);
  // Assigned on mount: saving only happens in the browser, starting from the body as opened.
  let autosave!: Autosave;

  const edit = (text: string) => {
    setBody(text);
    writeDraft(props.date, text);
    autosave.change(text);
  };

  // Leaving the date (the keyed editor unmounts) or hiding the page (iPhone backgrounding) saves at once.
  onSettled(() => {
    autosave = createAutosave({
      initial: props.opened?.body ?? "",
      save: (text) => saveEntryBodyFn({ data: { date: props.date, body: text } }),
      onStatus: (next, error) => {
        setSaveError(
          next === "error" ? (error instanceof Error ? error.message : String(error)) : null,
        );
      },
      // Keep the draft if more was typed while this save was in flight.
      onSaved: (saved) => {
        if (body() === saved) {
          clearDraft(props.date);
        }
      },
    });
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        void autosave.flush();
      }
    };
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
    const asking = new AbortController();
    void restoreDialog.open({ signal: asking.signal }).then((result) => {
      if (result.returnValue === "restore") {
        edit(draft.body);
      } else if (result.returnValue === "discard") {
        clearDraft(props.date);
      }
    });
    return () => asking.abort();
  });

  return (
    <>
      <Show when={saveError() !== null}>
        <p {...attrs(styles.error)} role="alert">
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
        <AlertDialogBackdrop {...attrs(styles.backdrop)} />
        <AlertDialogContent {...attrs(styles.dialog)}>
          <AlertDialogTitle {...attrs(styles.dialogTitle)}>Unsaved draft</AlertDialogTitle>
          <AlertDialogDescription {...attrs(styles.dialogDescription)}>
            Restore the draft you haven't saved?
          </AlertDialogDescription>
          <div {...attrs(styles.dialogActions)}>
            <AlertDialogClose {...attrs(buttons.text)} value="discard">
              Discard
            </AlertDialogClose>
            <AlertDialogClose {...attrs(buttons.base, buttons.save)} value="restore">
              Restore
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const styles = create({
  error: {
    margin: 0,
    paddingBlock: 8,
    paddingInline: 16,
    color: colors.accent,
    borderBottomColor: colors.line,
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
  },
  backdrop: {
    inset: 0,
    backgroundColor: "rgb(0 0 0 / 30%)",
    position: "fixed",
  },
  dialog: {
    padding: 20,
    borderColor: colors.line,
    borderRadius: radii.card,
    borderStyle: "solid",
    borderWidth: 1,
    backgroundColor: colors.surface,
    boxShadow: shadows.popup,
    color: colors.fg,
    position: "fixed",
    translate: "-50% -50%",
    left: "50%",
    top: "30%",
    width: "min(360px, calc(100vw - 32px))",
  },
  dialogTitle: {
    fontSize: 17,
    marginBottom: 4,
    marginTop: 0,
  },
  dialogDescription: {
    color: colors.muted,
    marginBottom: 16,
    marginTop: 0,
  },
  dialogActions: {
    gap: 8,
    display: "flex",
    justifyContent: "flex-end",
  },
});
