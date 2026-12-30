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
import { createDeferred, createSignal, flush, onCleanup } from "solid-js";
import { asking } from "../calls/ask";
import { formatIsoDate } from "../shared/date";
import { fetchDates } from "../diary/diary.functions";
import "./calendar.css";

// Not the first entry: the year list must never stand between the owner and a day.
const EARLIEST = "1900-01-01";

interface Marks {
  dates: ReadonlySet<string>;
  failed: boolean;
}

const NO_MARKS: Marks = { dates: new Set(), failed: false };

async function* loadMarks(month: string, signal: AbortSignal): AsyncGenerator<Marks, void> {
  const { daysInMonth } = Temporal.PlainYearMonth.from(month);
  const data = { from: `${month}-01`, to: `${month}-${daysInMonth}` };
  for await (const dates of asking((attempt) => fetchDates({ data, signal: attempt }), signal)) {
    yield { dates: new Set(dates), failed: dates === undefined };
  }
}

export function CalendarPopup(props: {
  date: string;
  today: string;
  onPick: (target: string) => void;
}) {
  const [shownMonth, setShownMonth] = createSignal<string>();
  const [picked, setPicked] = createSignal(false);
  let trigger!: HTMLButtonElement;

  const isOpen = () => shownMonth() !== undefined;
  const month = () => shownMonth() ?? props.date.slice(0, 7);
  const marks = createDeferred<Marks>(
    () => {
      const shown = shownMonth();
      if (shown === undefined) {
        return NO_MARKS;
      }
      const closed = new AbortController();
      onCleanup(() => closed.abort());
      return loadMarks(shown, closed.signal);
    },
    { loadingValue: NO_MARKS },
  );
  const hasEntry = (date: string) => marks().dates.has(date);

  function change(open: boolean) {
    if (open) {
      setPicked(false);
    }
    setShownMonth(open ? props.date.slice(0, 7) : undefined);
  }

  function pick(target: string) {
    // Not left to the popover: it gives focus back a moment after closing, over what `onPick` focused.
    setPicked(true);
    setShownMonth(undefined);
    flush();
    trigger.focus();
    props.onPick(target);
  }

  return (
    <Popover open={isOpen()} onOpenChange={change}>
      <PopoverTrigger class="calendar-trigger" ref={trigger}>
        {formatIsoDate(props.date)}
      </PopoverTrigger>
      <PopoverContent
        class="calendar"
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
          onMonthChange={(next) => setShownMonth(next)}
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
            <CalendarHeading class="visually-hidden" />
            <CalendarMonthSelect class="calendar-select" aria-label="Month" />
            <CalendarYearSelect class="calendar-select" aria-label="Year" />
            <CalendarNext class="calendar-step" aria-label="Next month" />
          </div>
          <CalendarGrid class="calendar-grid">
            <CalendarWeekdays />
            <CalendarWeeks>
              {(cell) => {
                // Not left to the calendar: choosing the open date changes no value, and it would
                // take the focus back to the day.
                const pickOpenDate = (event: Event) => {
                  if (cell.date === props.date) {
                    event.preventDefault();
                    pick(cell.date);
                  }
                };
                return (
                  <CalendarDay
                    value={cell.date}
                    class={["calendar-day", { "has-entry": hasEntry(cell.date) }]}
                    aria-description={hasEntry(cell.date) ? "Has an entry" : undefined}
                    onClick={pickOpenDate}
                    onKeyDown={(event: KeyboardEvent) => {
                      if (event.key === "Enter" || event.key === " ") {
                        pickOpenDate(event);
                      }
                    }}
                  />
                );
              }}
            </CalendarWeeks>
          </CalendarGrid>
        </Calendar>
        <button type="button" class="calendar-today" onClick={() => pick("today")}>
          Today
        </button>
        <div class="calendar-status" role="status">
          {marks().failed ? "Couldn’t load the marks. Trying again…" : ""}
        </div>
      </PopoverContent>
    </Popover>
  );
}
