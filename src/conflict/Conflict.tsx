import {
  createDeferred,
  createEffect,
  createSignal,
  For,
  onCleanup,
  onSettled,
  Show,
} from "solid-js";
import { pause } from "../calls/ask";
import { compare } from "./compare";
import type { Part } from "./compare";
import "./conflict.css";

const ARM_AFTER = 800;
// Not at each key: comparing two long texts would hold up the typing.
const TYPING_PAUSE = 300;

export function showConflict() {
  // Not only scrolled to: the focus has to leave the editor, or the keyboard can cover the choice.
  document.querySelector<HTMLElement>(".conflict-note")?.focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

function Side(props: { id: string; title: string; choose: string; onChoose: () => void }) {
  const [armed, setArmed] = createSignal(false);
  // Not at once: the conflict can appear while the writer types, and a button must not take a tap
  // meant for the text.
  onSettled(() => {
    const timer = setTimeout(() => setArmed(true), ARM_AFTER);
    return () => clearTimeout(timer);
  });
  return (
    <div class="conflict-side">
      <h2 id={props.id}>{props.title}</h2>
      <button type="button" disabled={!armed()} onClick={() => props.onChoose()}>
        {props.choose}
      </button>
    </div>
  );
}

export function OwnChoice(props: { onKeep: () => void }) {
  return <Side id="conflict-own" title="Your text" choose="Keep my text" onChoose={props.onKeep} />;
}

export function OtherText(props: { own: string; other: string; onUse: () => void }) {
  let box!: HTMLDivElement;
  const parts = createDeferred<Array<Part> | undefined>(
    async (previous) => {
      const { own, other } = props;
      const outdated = new AbortController();
      onCleanup(() => outdated.abort());
      if (previous !== undefined) {
        await pause(TYPING_PAUSE, outdated.signal);
      }
      return compare(own, other);
    },
    { loadingValue: undefined },
  );

  // Not each time: the marks change as the writer types, and the box must not move under a reader.
  let isShown = false;
  createEffect(parts, () => {
    const first = box.querySelector("mark");
    if (first === null || isShown) {
      return;
    }
    isShown = true;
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
        <div class="conflict-text" lang="ja" tabindex="0" ref={box}>
          <For each={parts() ?? [{ text: props.other, differs: false }]} keyed={false}>
            {(part) => (
              <Show when={part().differs} fallback={<span>{part().text}</span>}>
                <mark>{part().text}</mark>
              </Show>
            )}
          </For>
        </div>
      </section>
    </>
  );
}
