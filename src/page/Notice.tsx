import { Link } from "@tanstack/solid-router";
import { Match, Show, Switch, useContext } from "solid-js";
import { showConflict } from "../conflict/Conflict";
import { formatShortDate } from "../shared/date";
import { SessionContext } from "./session";

export function Notice() {
  const { opened, today, otherConflicts, formatFailed } = useContext(SessionContext);
  const view = () => opened()?.view();

  return (
    // Not drawn only with a message: screen readers hear what appears in an element that is there.
    <div class="header-notice" role="status">
      <Switch>
        <Match when={view()?.writing.kind === "conflict"}>
          <button type="button" onClick={showConflict}>
            <span>Not saved: conflict</span>
          </button>
        </Match>
        <Match when={view()?.late}>
          <span>Not saved. Retrying…</span>
        </Match>
        <Match when={formatFailed()}>
          <span>Couldn’t format.</span>
        </Match>
        <Match when={otherConflicts().at(-1)}>
          {(date) => (
            <Link to="/{-$date}" params={{ date: date() }}>
              <Show
                when={otherConflicts().length === 1}
                fallback={<span>{otherConflicts().length} conflicts</span>}
              >
                <span>
                  Conflict on <span class="header-day">{formatShortDate(date(), today())}</span>
                </span>
              </Show>
            </Link>
          )}
        </Match>
      </Switch>
    </div>
  );
}
