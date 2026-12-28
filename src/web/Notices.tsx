import { createSignal, Match, onSettled, Show, Switch } from "solid-js";
import { formatShortDay } from "../lib/date";
import { pathOf } from "./session/routes";

const SLOW_LOAD = 1000;

/** Stands where the text will be, while there is none. */
export function Waiting(props: { failed: boolean }) {
  const [slow, setSlow] = createSignal(false);
  onSettled(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD);
    return () => clearTimeout(timer);
  });
  return (
    <p class={["page-waiting", { "page-failed": props.failed }]} role="status">
      {props.failed ? "Couldn’t load. Trying again…" : slow() ? "Loading…" : ""}
    </p>
  );
}

/**
 * What the writer should know, one thing at a time, in the header: there it moves no text. Each
 * message fits in two lines beside a long date on a phone that is 320px wide. The element stays, so
 * that screen readers hear what appears in it.
 */
export function Notice(props: {
  /** Whether the open date has a conflict. */
  conflict: boolean;
  onShowConflict: () => void;
  late: boolean;
  formatFailed: boolean;
  /** Other dates that have a conflict, oldest first. */
  conflicts: Array<string>;
  today: string | undefined;
  onPick: (date: string) => void;
}) {
  return (
    <div class="bar-notice" role="status">
      <Switch>
        <Match when={props.conflict}>
          <button type="button" onClick={() => props.onShowConflict()}>
            <span>Not saved: conflict</span>
          </button>
        </Match>
        <Match when={props.late}>
          <span>Not saved. Retrying…</span>
        </Match>
        <Match when={props.formatFailed}>
          <span>Couldn’t format.</span>
        </Match>
        <Match when={props.conflicts.at(-1)}>
          {(day) => (
            <a
              href={pathOf(day())}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
                  event.preventDefault();
                  props.onPick(day());
                }
              }}
            >
              <Show
                when={props.conflicts.length === 1}
                fallback={<span>{props.conflicts.length} conflicts</span>}
              >
                <span>
                  Conflict on{" "}
                  <span class="bar-notice-day">{formatShortDay(day(), props.today)}</span>
                </span>
              </Show>
            </a>
          )}
        </Match>
      </Switch>
    </div>
  );
}
