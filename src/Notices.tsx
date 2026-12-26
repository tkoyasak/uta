import { createSignal, Match, onSettled, Switch } from "solid-js";

const SLOW_LOAD = 1000;

const monthAndDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

/** A date in the little room of the header, with the year only when it is another one. */
function shortDay(date: string, today: string | undefined) {
  const year = date.slice(0, 4);
  const day = monthAndDay.format(new Date(`${date}T00:00:00Z`));
  return year === today?.slice(0, 4) ? day : `${day}, ${year}`;
}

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
 * What the writer should know, one thing at a time, in the header: there it moves no text. The
 * element stays, so that screen readers hear what appears in it.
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
            <span>Not saved: changed elsewhere</span>
          </button>
        </Match>
        <Match when={props.late}>
          <span>Not saved yet. Trying again…</span>
        </Match>
        <Match when={props.formatFailed}>
          <span>Couldn’t format.</span>
        </Match>
        <Match when={props.conflicts.at(-1)}>
          {(day) => (
            <a
              href={`/${day()}`}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
                  event.preventDefault();
                  props.onPick(day());
                }
              }}
            >
              <span>
                Conflict on <span class="bar-notice-day">{shortDay(day(), props.today)}</span>
                {props.conflicts.length > 1 ? ` and ${props.conflicts.length - 1} more` : ""}
              </span>
            </a>
          )}
        </Match>
      </Switch>
    </div>
  );
}
