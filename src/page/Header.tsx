import { useShortcutHint } from "@ui-sdk/solid/shortcuts";
import { CalendarPopup } from "../calendar/CalendarPopup";
import type { View } from "../saving/desk";
import { Notice } from "./Notice";
import { SearchIcon } from "./SearchIcon";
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
        <SearchIcon />
      </button>
    </header>
  );
}
