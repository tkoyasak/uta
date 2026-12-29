import { createEffect, createSignal } from "solid-js";
import type { EditorHandle } from "../editor/Editor";

const FORMAT_NOTICE = 6000;

export function createFormatting(editor: { current: EditorHandle | undefined }) {
  const [formatFailed, setFormatFailed] = createSignal(false);

  function format() {
    editor.current?.format().then(
      () => setFormatFailed(false),
      () => setFormatFailed(true),
    );
  }

  createEffect(formatFailed, (failed) => {
    if (!failed) {
      return undefined;
    }
    const timer = setTimeout(() => setFormatFailed(false), FORMAT_NOTICE);
    return () => clearTimeout(timer);
  });

  return { format, formatFailed };
}
