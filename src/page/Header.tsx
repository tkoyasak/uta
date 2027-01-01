import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-sdk/solid/tooltip";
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
  return (
    <header class="header">
      <div class="header-date">
        <CalendarPopup date={props.view.date} onPick={props.onPick} onSearch={props.onSearch} />
      </div>
      <Notice view={props.view} formatFailed={props.formatFailed} />
      <Tooltip shortcut="mod+k">
        <TooltipTrigger class="header-search" onClick={() => props.onSearch()}>
          <SearchIcon />
        </TooltipTrigger>
        <TooltipContent class="header-hint" side="bottom" collisionPadding={8}>
          Search <TooltipShortcut />
        </TooltipContent>
      </Tooltip>
    </header>
  );
}
