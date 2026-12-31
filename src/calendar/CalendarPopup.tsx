import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/solid/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/solid/popover";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@ui-sdk/solid/select";
import { createDeferred, createSignal, flush, For, onCleanup, onSettled } from "solid-js";
import { asking } from "../calls/ask";
import { formatIsoDate, todayInTokyo } from "../lib/date";
import { findDates } from "./calendar.functions";
import "./calendar.css";

const EARLIEST = "2020-01-01";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

function monthsUntil(latest: string) {
  const first = Temporal.PlainDate.from(EARLIEST);
  const { months } = first.until(latest, { largestUnit: "months" });
  return Array.from({ length: months + 1 }, (_, index) => {
    const start = first.add({ months: index });
    return { value: start.toString().slice(0, 7), label: monthFormat.format(start) };
  });
}

// Not left to the select: it scrolls each month that the pointer reaches fully into view.
function ignorePointing(list: HTMLElement) {
  list.addEventListener("pointermove", (event) => event.stopPropagation(), { capture: true });
}

interface Marks {
  dates: ReadonlySet<string>;
  failed: boolean;
}

const NO_MARKS: Marks = { dates: new Set(), failed: false };

async function* loadMarks(
  month: string,
  before: Marks,
  isOpen: boolean,
  signal: AbortSignal,
): AsyncGenerator<Marks, void> {
  for await (const dates of asking(() => findDates({ data: { month }, signal }), signal)) {
    yield {
      dates: dates === undefined ? before.dates : new Set(dates),
      failed: dates === undefined && isOpen,
    };
    // Not tried again while it is closed: opening it asks once more.
    if (!isOpen) {
      return;
    }
  }
}

const monthToShow = (date: string) => (date < EARLIEST ? EARLIEST : date).slice(0, 7);

export function CalendarPopup(props: { date: string; onPick: (date: string) => void }) {
  const [isOpen, setOpen] = createSignal(false);
  const [month, setMonth] = createSignal(() => monthToShow(props.date));
  const [picked, setPicked] = createSignal(false);
  const [isBuiltAhead, setBuiltAhead] = createSignal(false);
  let trigger!: HTMLButtonElement;

  // Not only while it is open: the days would change their color when the answer arrives.
  const marks = createDeferred<Marks>(
    (before = NO_MARKS) => {
      const replaced = new AbortController();
      onCleanup(() => replaced.abort());
      return loadMarks(month(), before, isOpen(), replaced.signal);
    },
    { loadingValue: NO_MARKS },
  );
  const hasEntry = (date: string) => marks().dates.has(date);

  // Not left to the first opening: its code runs for the first time then, and the page stood still
  // for a tenth of a second.
  onSettled(() => {
    const timer = setTimeout(() => setBuiltAhead(!isOpen()));
    return () => clearTimeout(timer);
  });

  function change(open: boolean) {
    if (open) {
      // Not kept for later openings: the calendar would go on from the day that had the focus.
      setBuiltAhead(false);
      setPicked(false);
    }
    setMonth(monthToShow(props.date));
    setOpen(open);
  }

  function pick(date: string) {
    // Not left to the popover: it gives focus back a moment after closing, over what `onPick` focused.
    setPicked(true);
    setOpen(false);
    flush();
    trigger.focus();
    props.onPick(date);
  }

  return (
    <Popover open={isOpen()} onOpenChange={change}>
      {/* Not named by its text: a screen reader would spell the date. */}
      <PopoverTrigger class="calendar-trigger" ref={trigger} aria-label={formatIsoDate(props.date)}>
        <span class="calendar-characters">
          <For each={Array.from(formatIsoDate(props.date))} keyed={false}>
            {(character) => <span>{character()}</span>}
          </For>
        </span>
      </PopoverTrigger>
      <PopoverContent
        class="calendar"
        aria-label="Choose a date"
        keepMounted={isBuiltAhead()}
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
          max={todayInTokyo()}
          today={todayInTokyo()}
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
            <Select
              items={monthsUntil(todayInTokyo())}
              value={month()}
              onValueChange={(next) => {
                if (next !== null) {
                  setMonth(next);
                }
              }}
            >
              <SelectTrigger class="calendar-select" aria-label="Month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                ref={ignorePointing}
                class="calendar-months"
                collisionPadding={8}
                sideOffset={4}
                // Not left to the select: after a tap, it would show the list from its first month.
                initialFocus="[data-selected]"
              />
            </Select>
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
        <div class="calendar-status" role="status">
          {marks().failed ? "Couldn’t load the marks. Trying again…" : ""}
        </div>
      </PopoverContent>
    </Popover>
  );
}
