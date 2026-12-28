import { createEffect, createMemo, createSignal, For, onSettled, untrack } from "solid-js";
import { keepAsking } from "../../entries/keep-asking";
import { compare } from "./compare";
import type { presentableDiff } from "../../../lib/diff";
import "./conflict.css";

const ARM_AFTER = 800;
/** The marks wait for a pause this long in the typing. */
const PAUSE = 300;

/** A side's heading and the button that keeps it. */
function Side(props: { id: string; title: string; choose: string; onChoose: () => void }) {
  const [armed, setArmed] = createSignal(false);
  // The conflict can appear while the writer types: a button must not take a tap meant for the text.
  onSettled(() => {
    const timer = setTimeout(() => setArmed(true), ARM_AFTER);
    return () => clearTimeout(timer);
  });
  return (
    <div class="conflict-head">
      <h2 id={props.id}>{props.title}</h2>
      <button
        type="button"
        class="conflict-choice"
        disabled={!armed()}
        onClick={() => props.onChoose()}
      >
        {props.choose}
      </button>
    </div>
  );
}

/** Heads the editor, which holds the writer's text. */
export function OwnText(props: { onKeep: () => void }) {
  return <Side id="conflict-own" title="Your text" choose="Keep my text" onChoose={props.onKeep} />;
}

/** Says what happened, and shows the server's text with what differs from the writer's marked. */
export function OtherText(props: { own: string; other: string; onUse: () => void }) {
  const [diff, setDiff] = createSignal<{ run: typeof presentableDiff }>();
  // Until it is there, the text is shown unmarked.
  onSettled(() =>
    keepAsking(
      () => import("../../../lib/diff"),
      (loaded) => setDiff({ run: loaded.presentableDiff }),
    ),
  );
  // Each key makes a new state of the entry, so `props.other` tells of a change when there is none.
  const other = createMemo(() => props.other);
  const [own, setOwn] = createSignal(untrack(() => props.own));
  createEffect(
    () => props.own,
    (typed) => {
      const timer = setTimeout(() => setOwn(typed), PAUSE);
      return () => clearTimeout(timer);
    },
  );
  const parts = createMemo(() => {
    const run = diff()?.run;
    return run === undefined ? [{ text: other(), differs: false }] : compare(run, own(), other());
  });

  // Once: the marks change as the writer types, and the box must not move under a reader.
  let shown = false;
  createEffect(parts, () => {
    const first = document.querySelector(".conflict-differs");
    const box = first?.parentElement;
    if (!first || !box || shown) {
      return;
    }
    shown = true;
    // Not `scrollIntoView`, which scrolls the page too.
    box.scrollTop +=
      first.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
  });

  return (
    <>
      <p class="conflict-note" role="alert" tabindex="-1">
        This day was changed elsewhere, so your text is not being saved. Keep one of the two. The
        other is discarded.
      </p>
      <section class="conflict-other" aria-labelledby="conflict-other">
        <Side
          id="conflict-other"
          title="The other text"
          choose="Use the other text"
          onChoose={props.onUse}
        />
        <div class="conflict-text" tabindex="0">
          <For each={parts()} keyed={false}>
            {(part) => <span class={{ "conflict-differs": part().differs }}>{part().text}</span>}
          </For>
        </div>
      </section>
    </>
  );
}
