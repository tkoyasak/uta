import { ClientOnly } from "@tanstack/solid-router";
import { Show, useContext } from "solid-js";
import { OtherText, OwnChoice } from "../conflict/Conflict";
import { Editor } from "../editor/Editor";
import type { EditorHandle } from "../editor/Editor";
import { SessionContext } from "./session";

export function EntryPage() {
  const { opened, editor } = useContext(SessionContext);

  function ready(handle: EditorHandle) {
    editor.current = handle;
    // Not over a popup that was opened while the entry was loading.
    if (!document.activeElement?.closest("[role=dialog]")) {
      handle.focus();
    }
    return () => {
      editor.current = undefined;
    };
  }

  function settle(choose: () => void) {
    choose();
    editor.current?.focus();
  }

  return (
    // Not `Show` alone, although the server never draws an entry: the Worker would then load the editor
    // each time it starts.
    <ClientOnly>
      <Show when={opened()} keyed>
        {({ writer, view }) => {
          const conflict = () => {
            const { writing } = view();
            return writing.kind === "conflict" ? writing : undefined;
          };
          return (
            <>
              <Show when={conflict()}>
                {(writing) => (
                  <OtherText
                    own={writing().text}
                    other={writing().theirs.body}
                    onUse={() => settle(() => writer.takeTheirs())}
                  />
                )}
              </Show>
              <div class="page-text">
                <Show when={conflict()}>
                  <OwnChoice onKeep={() => settle(() => writer.keepOwn())} />
                </Show>
                <Editor writer={writer} onReady={ready} />
              </div>
            </>
          );
        }}
      </Show>
    </ClientOnly>
  );
}
