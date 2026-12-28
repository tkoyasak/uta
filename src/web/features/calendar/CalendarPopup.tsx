import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
} from "@ui-sdk/solid/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/solid/popover";
import { createEffect, createSignal, flush, onSettled } from "solid-js";
import { formatDay } from "../../../lib/date";
import { loadDates } from "../../entries/api";
import { keepAsking } from "../../entries/keep-asking";
import { monthRange } from "./month";
import "./calendar.css";

/** Far enough back that the year list never stands between the owner and a day. */
const EARLIEST = "1900-01-01";

export default function CalendarPopup(props: {
  date: string;
  today: string;
  /** Whether to open as soon as it is there. */
  openAtOnce: boolean;
  /** Gets the date of a day, or "today" from the button. */
  onPick: (target: string) => void;
}) {
  const [open, setOpen] = createSignal(false);
  const [month, setMonth] = createSignal("");
  const [marked, setMarked] = createSignal<ReadonlySet<string>>(new Set<string>());
  const [picked, setPicked] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  let trigger: HTMLButtonElement | undefined;

  createEffect(
    () => (open() ? month() : undefined),
    (shown) => {
      setFailed(false);
      if (shown === undefined) {
        return undefined;
      }
      const { from, to } = monthRange(shown);
      return keepAsking(
        (signal) => loadDates(from, to, signal),
        (dates) => {
          setMarked(new Set(dates));
          setFailed(false);
        },
        () => {
          setMarked(new Set<string>());
          setFailed(true);
        },
      );
    },
  );

  const change = (next: boolean) => {
    if (next) {
      setMonth(props.date.slice(0, 7));
      setPicked(false);
    }
    setOpen(next);
  };

  onSettled(() => {
    if (props.openAtOnce) {
      change(true);
    }
  });

  const pick = (target: string) => {
    // Not left to the popover: it gives focus back a moment after closing, over what `onPick` focused.
    setPicked(true);
    setOpen(false);
    flush();
    trigger?.focus();
    props.onPick(target);
  };

  return (
    <Popover open={open()} onOpenChange={change}>
      <PopoverTrigger class="calendar-trigger" ref={trigger}>
        {formatDay(props.date)}
      </PopoverTrigger>
      <PopoverContent
        class="calendar-popup"
        aria-label="Choose a date"
        collisionPadding={8}
        sideOffset={6}
        finalFocus={picked() ? "none" : "trigger"}
        initialFocus='[data-slot="calendar-day"][tabindex="0"]'
      >
        <Calendar
          value={props.date}
          onValueChange={(value) => {
            if (typeof value === "string") {
              pick(value);
            }
          }}
          month={month()}
          onMonthChange={(next) => setMonth(next)}
          min={EARLIEST}
          max={props.today}
          today={props.today}
          weekStartsOn={0}
          locale="en-US"
          monthFormat="short"
          weekdayFormat="short"
          fixedWeeks
          showOutsideDays={false}
        >
          <div class="calendar-bar">
            <CalendarPrevious class="calendar-step" aria-label="Previous month" />
            <CalendarHeading class="calendar-heading" />
            <CalendarMonthSelect class="calendar-select" aria-label="Month" />
            <CalendarYearSelect class="calendar-select" aria-label="Year" />
            <CalendarNext class="calendar-step" aria-label="Next month" />
          </div>
          <CalendarGrid class="calendar-grid">
            <CalendarWeekdays />
            <CalendarWeeks>
              {(cell) => (
                <CalendarDay
                  value={cell.date}
                  class={["calendar-day", { "has-entry": marked().has(cell.date) }]}
                  aria-description={marked().has(cell.date) ? "Has an entry" : undefined}
                  // Choosing the open date changes no value, but should still close the popup. The
                  // calendar must not act on it too: it would take the focus back to the day.
                  onClick={(event: MouseEvent) => {
                    if (cell.date === props.date) {
                      event.preventDefault();
                      pick(cell.date);
                    }
                  }}
                  onKeyDown={(event: KeyboardEvent) => {
                    if (cell.date === props.date && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      pick(cell.date);
                    }
                  }}
                />
              )}
            </CalendarWeeks>
          </CalendarGrid>
        </Calendar>
        <button type="button" class="calendar-today" onClick={() => pick("today")}>
          Today
        </button>
        <div class="calendar-status" role="status">
          {failed() ? "Couldn’t load the marks. Trying again…" : ""}
        </div>
      </PopoverContent>
    </Popover>
  );
}
