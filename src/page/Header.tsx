import { useShortcutHint } from "@ui-sdk/solid/shortcuts";
import { CalendarPopup } from "../calendar/CalendarPopup";
import type { View } from "../saving/desk";
import { Notice } from "./Notice";
import "./header.css";

export function Header(props: {
  view: View;
  formatFailed: boolean;
  onPick: (date: string) => void;
  onSearch: () => void;
}) {
  const keys = useShortcutHint("mod+k");

  return (
    <header class="header">
      <div class="header-date">
        <CalendarPopup date={props.view.date} onPick={props.onPick} />
      </div>
      <Notice view={props.view} formatFailed={props.formatFailed} />
      <button
        type="button"
        class="header-search"
        aria-label="Search"
        aria-keyshortcuts={keys.ariaKeyshortcuts()}
        title={`Search (${keys.text()})`}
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
