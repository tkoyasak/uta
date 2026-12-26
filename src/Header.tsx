import { useShortcutHint } from "@ui-sdk/solid/shortcuts";
import { Errored, lazy, Loading, Show } from "solid-js";
import type { Element } from "solid-js";
import { formatDay } from "../shared/date";
import "./header.css";

const CalendarPopup = lazy(() => import("./features/calendar/CalendarPopup"));

/** Stands where the calendar's button comes once it has loaded. */
function DateLabel(props: { date: string }) {
  return <span class="bar-label">{formatDay(props.date)}</span>;
}

/** The date, which opens the calendar, and the button of the search. */
export function Header(props: {
  date: string | undefined;
  today: string | undefined;
  withCalendar: boolean;
  onPick: (date: string) => void;
  onSearch: () => void;
  children?: Element;
}) {
  const searchKeys = useShortcutHint("mod+k");

  return (
    <header class="bar">
      <div class="bar-date">
        <Show when={props.date}>
          {(day) => (
            <Show when={props.withCalendar} fallback={<DateLabel date={day()} />}>
              <Errored fallback={<DateLabel date={day()} />}>
                <Loading fallback={<DateLabel date={day()} />}>
                  <CalendarPopup date={day()} today={props.today ?? day()} onPick={props.onPick} />
                </Loading>
              </Errored>
            </Show>
          )}
        </Show>
      </div>
      {props.children}
      <button
        type="button"
        class="bar-search"
        aria-label="Search"
        aria-keyshortcuts={searchKeys.ariaKeyshortcuts()}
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
