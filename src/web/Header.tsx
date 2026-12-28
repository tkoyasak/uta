import { useShortcutHint } from "@ui-sdk/solid/shortcuts";
import { Errored, Loading, Show } from "solid-js";
import type { Element } from "solid-js";
import { formatDay } from "../lib/date";
import { createOpenWhenLoaded } from "./open-when-loaded";
import { CalendarPopup } from "./parts";
import "./header.css";

/** Stands where the calendar's button comes once it has loaded, and notes a tap made before that. */
function DateButton(props: { date: string; asked: boolean; onAsk: () => void }) {
  return (
    <button
      type="button"
      class="bar-label"
      aria-busy={props.asked ? "true" : "false"}
      onClick={() => props.onAsk()}
    >
      {formatDay(props.date)}
    </button>
  );
}

/** The date, which opens the calendar, and the button of the search. */
export function Header(props: {
  date: string | undefined;
  today: string | undefined;
  withCalendar: boolean;
  /** Gets a date, or "today". */
  onPick: (target: string) => void;
  /** Whether the search was asked for and has not loaded yet. */
  searchAsked: boolean;
  onSearch: () => void;
  children?: Element;
}) {
  const searchKeys = useShortcutHint("mod+k");
  const calendar = createOpenWhenLoaded();

  return (
    <header class="bar">
      <div class="bar-date">
        <Show when={props.date}>
          {(day) => {
            const standIn = () => (
              <DateButton date={day()} asked={calendar.asked()} onAsk={calendar.ask} />
            );
            // Not a button: a calendar that broke while it was drawn never comes.
            const label = <span class="bar-label">{formatDay(day())}</span>;
            return (
              <Show when={props.withCalendar} fallback={standIn()}>
                <Errored fallback={label}>
                  <Loading fallback={standIn()}>
                    <CalendarPopup
                      date={day()}
                      today={props.today ?? day()}
                      openAtOnce={calendar.asked()}
                      onPick={props.onPick}
                    />
                  </Loading>
                </Errored>
              </Show>
            );
          }}
        </Show>
      </div>
      {props.children}
      <button
        type="button"
        class="bar-search"
        aria-label="Search"
        aria-keyshortcuts={searchKeys.ariaKeyshortcuts()}
        aria-busy={props.searchAsked ? "true" : "false"}
        title={`Search (${searchKeys.text()})`}
        disabled={props.today === undefined}
        onClick={() => props.onSearch()}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m12.8 12.8 4.2 4.2" />
        </svg>
      </button>
    </header>
  );
}
