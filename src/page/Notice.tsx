import { Match, Show, Switch } from "solid-js";
import { showConflict } from "../conflict/Conflict";
import type { View } from "../saving/desk";
import { formatShortDate, todayInTokyo } from "../shared/date";

export function Notice(props: { view: View; formatFailed: boolean }) {
  return (
    // Not drawn only with a message: screen readers hear what appears in an element that is there.
    <div class="header-notice" role="status">
      <Switch>
        <Match when={props.view.state === "conflict"}>
          <button type="button" onClick={showConflict}>
            <span>Not saved: conflict</span>
          </button>
        </Match>
        <Match when={props.view.isLate}>
          <span>Not saved. Retrying…</span>
        </Match>
        <Match when={props.formatFailed}>
          <span>Couldn’t format.</span>
        </Match>
        <Match when={props.view.conflicts.at(-1)}>
          {(date) => (
            // Not `addressOf`: after midnight, `/` would lead to the next day.
            <a href={`/${date()}`}>
              <Show
                when={props.view.conflicts.length === 1}
                fallback={<span>{props.view.conflicts.length} conflicts</span>}
              >
                <span>
                  Conflict on{" "}
                  <span class="header-day">{formatShortDate(date(), todayInTokyo())}</span>
                </span>
              </Show>
            </a>
          )}
        </Match>
      </Switch>
    </div>
  );
}
