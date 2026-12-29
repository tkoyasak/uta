import { ClientOnly } from "@tanstack/solid-router";
import { useShortcutHint } from "@ui-sdk/solid/shortcuts";
import { Show, useContext } from "solid-js";
import { CalendarPopup } from "../calendar/CalendarPopup";
import { Notice } from "./Notice";
import { SessionContext } from "./session";
import "./header.css";

export function Header(props: {
  onPick: (target: string) => void;
  onSearch: () => void;
  formatFailed: boolean;
}) {
  const { date, today } = useContext(SessionContext);
  const keys = useShortcutHint("mod+k");

  return (
    <header class="bar">
      <div class="bar-date">
        {/* The page that the server drew does not know the address. */}
        <ClientOnly>
          <Show when={date()}>
            {(day) => <CalendarPopup date={day()} today={today() ?? day()} onPick={props.onPick} />}
          </Show>
        </ClientOnly>
      </div>
      <Notice formatFailed={props.formatFailed} />
      <button
        type="button"
        class="bar-search"
        aria-label="Search"
        aria-keyshortcuts={keys.ariaKeyshortcuts()}
        title={`Search (${keys.text()})`}
        disabled={today() === undefined}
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
