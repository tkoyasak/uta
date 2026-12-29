import { Link } from "@tanstack/solid-router";
import { Match, Show, Switch, useContext } from "solid-js";
import { formatShortDate } from "../diary/date";
import { DiaryContext } from "./diary";

function showConflict() {
  // Not only scrolled to: the focus has to leave the editor, or the keyboard can cover the choice.
  document.querySelector<HTMLElement>(".conflict-note")?.focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

export function Notice(props: { formatFailed: boolean }) {
  const { opened, today, conflicts } = useContext(DiaryContext);
  const view = () => opened()?.view();

  return (
    // Not drawn only with a message: screen readers hear what appears in an element that is there.
    <div class="bar-notice" role="status">
      <Switch>
        <Match when={view()?.writing.kind === "conflict"}>
          <button type="button" onClick={showConflict}>
            <span>Not saved: conflict</span>
          </button>
        </Match>
        <Match when={view()?.late}>
          <span>Not saved. Retrying…</span>
        </Match>
        <Match when={props.formatFailed}>
          <span>Couldn’t format.</span>
        </Match>
        <Match when={conflicts().at(-1)}>
          {(date) => (
            <Link to="/{-$date}" params={{ date: date() === today() ? undefined : date() }}>
              <Show
                when={conflicts().length === 1}
                fallback={<span>{conflicts().length} conflicts</span>}
              >
                <span>
                  Conflict on <span class="bar-day">{formatShortDate(date(), today())}</span>
                </span>
              </Show>
            </Link>
          )}
        </Match>
      </Switch>
    </div>
  );
}
