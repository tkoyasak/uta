import { createMemo, Show } from "solid-js";
import { OtherText, OwnChoice } from "../conflict/Conflict";
import { Editor } from "../editor/Editor";
import type { EditorHandle } from "../editor/Editor";
import type { View } from "../saving/desk";
import type { Text } from "../saving/text";

export function Entry(props: {
  view: View;
  onReady: (handle: EditorHandle) => () => void;
  onChosen: () => void;
  onType: () => void;
}) {
  // Not one editor for all dates: undo would lead from one into another.
  const opened = createMemo(() =>
    props.view.state === "loading" ? undefined : props.view.writing,
  );
  const own = () => props.view.own;

  function choose(chosen: Text, rejected: Text) {
    props.view.writing.choose(chosen, rejected);
    props.onChosen();
  }

  return (
    <Show
      when={opened()}
      keyed
      fallback={
        <p class={["page-waiting", { "page-failing": props.view.hasFailed }]} role="status">
          {props.view.hasFailed ? "Couldn’t load. Trying again…" : "Loading…"}
        </p>
      }
    >
      {(writing) => (
        <>
          <Show when={props.view.other}>
            {(other) => (
              <OtherText
                own={own().body}
                other={other().body}
                onUse={() => choose(other(), own())}
              />
            )}
          </Show>
          <div class="page-text">
            <Show when={props.view.other}>
              {(other) => <OwnChoice other={other().body} onKeep={() => choose(own(), other())} />}
            </Show>
            <Editor
              text={own().body}
              onType={(body) => {
                writing.type(body, own());
                props.onType();
              }}
              onConverting={(active) => writing.setConverting(active)}
              onReady={props.onReady}
            />
          </div>
        </>
      )}
    </Show>
  );
}
