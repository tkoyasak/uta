import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeeks,
  createCalendarController,
} from "@ui-sdk/solid/calendar";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@ui-sdk/solid/select";
import { useShortcut } from "@ui-sdk/solid/shortcuts";
import { createDeferred, createSignal, flush, onCleanup, onSettled } from "solid-js";
import { asking } from "../calls/ask";
import { formatIsoDate, todayInTokyo } from "../lib/date";
import "../lib/dialog.css";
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

export function CalendarPopup(props: {
  date: string;
  onPick: (date: string) => void;
  onSearch: () => void;
}) {
  const [isOpen, setOpen] = createSignal(false);
  const [month, setMonth] = createSignal(() => monthToShow(props.date));
  const [picked, setPicked] = createSignal(false);
  const [isBuiltAhead, setBuiltAhead] = createSignal(false);
  let trigger!: HTMLButtonElement;
  let content!: HTMLDivElement;
  let grid!: HTMLTableElement;
  const calendar = createCalendarController();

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

  function closeForNext() {
    // Not left to the dialog: it gives focus back a moment after closing, over what comes next.
    setPicked(true);
    setOpen(false);
    flush();
    trigger.focus();
  }

  function pick(date: string) {
    closeForNext();
    props.onPick(date);
  }

  // Not left to the page: its shortcuts pause while a modal dialog is open.
  useShortcut(
    "mod+k",
    () => {
      closeForNext();
      props.onSearch();
    },
    { layer: () => content },
  );

  // Not left to the calendar: it moves by weeks, and the days here wrap after another number.
  function moveByRow(event: KeyboardEvent, date: string) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const from = Temporal.PlainDate.from(date);
    const column = (from.day - 1) % columns;
    const days = {
      ArrowUp: -columns,
      ArrowDown: columns,
      Home: -column,
      End: Math.min(columns - 1 - column, from.daysInMonth - from.day),
    }[event.key];
    if (days !== undefined) {
      event.preventDefault();
      const to = from.add({ days }).toString();
      const latest = todayInTokyo();
      calendar.focus(to < EARLIEST ? EARLIEST : to > latest ? latest : to);
    }
  }

  return (
    <Dialog open={isOpen()} onOpenChange={change}>
      <DialogTrigger class="calendar-trigger" ref={trigger}>
        <span class="calendar-date">{formatIsoDate(props.date)}</span>
      </DialogTrigger>
      <DialogBackdrop class="dialog-backdrop" />
      <DialogContent
        class="dialog"
        ref={content}
        keepMounted={isBuiltAhead()}
        finalFocus={picked() ? "none" : "trigger"}
        initialFocus='[data-slot="calendar-day"][tabindex="0"]'
      >
        <DialogTitle class="visually-hidden">Choose a date</DialogTitle>
        <Calendar
          class="calendar"
          controller={calendar}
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
          <CalendarGrid class="calendar-grid" ref={grid}>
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
                      } else {
                        moveByRow(event, cell.date);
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
      </DialogContent>
    </Dialog>
  );
}
