import { createEffect, createSignal } from "solid-js";
import type { EditorHandle } from "./features/editor/EntryEditor";

const NOTICE = 6000;

export function createFormatting(editor: () => EditorHandle | undefined) {
  const [failed, setFailed] = createSignal(false);
  createEffect(failed, (shown) => {
    if (!shown) {
      return undefined;
    }
    const timer = setTimeout(() => setFailed(false), NOTICE);
    return () => clearTimeout(timer);
  });

  async function format() {
    try {
      await editor()?.format();
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return { failed, run: () => void format() };
}
