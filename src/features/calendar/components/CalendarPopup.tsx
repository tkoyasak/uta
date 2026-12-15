import { endOfMonth, startOfMonth } from "@ui-sdk/core/date";
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/solid/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/solid/popover";
import { useNavigate } from "@tanstack/solid-router";
import { useServerFn } from "@tanstack/solid-start";
import { createDeferred, createSignal, onFlush } from "solid-js";
import { fetchEntryDates } from "../../../entities/entries/entries.functions";
import "./CalendarPopup.css";

interface Props {
  date: string;
  today: string;
}

const monthOf = (date: string) => date.slice(0, 7);

export function CalendarPopup(props: Props) {
  const navigate = useNavigate();
  const fetchEntryDatesFn = useServerFn(fetchEntryDates);
  const [open, setOpen] = createSignal(false);
  const [month, setMonth] = createSignal(() => monthOf(props.date));
  const marked = createDeferred<ReadonlySet<string>>((prev) => {
    if (!open()) {
      return prev ?? new Set();
    }
    const first = `${month()}-01`;
    return fetchEntryDatesFn({ data: { from: startOfMonth(first), to: endOfMonth(first) } }).then(
      (dates) => new Set(dates),
      () => new Set(),
    );
  });

  return (
    <Popover
      presentation="auto"
      open={open()}
      onOpenChange={(next) => {
        if (next) {
          setMonth(monthOf(props.date));
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger class="button button-icon" aria-label="Calendar">
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </PopoverTrigger>
      <PopoverContent
        class="calendar-popup"
        side="bottom"
        align="end"
        sideOffset={8}
        aria-label="Calendar"
      >
        <Calendar
          value={props.date}
          onValueChange={(picked) => {
            // Close now, not when the navigation it starts settles.
            onFlush(() => setOpen(false));
            if (typeof picked === "string" && picked !== props.date) {
              void navigate({ to: "/$date", params: { date: picked } });
            }
          }}
          month={month()}
          onMonthChange={setMonth}
          today={props.today}
          max={props.today}
          locale="en-US"
          weekStartsOn={0}
          weekdayFormat="short"
          monthFormat="short"
          showOutsideDays={false}
        >
          <div class="calendar-nav">
            <CalendarPrevious class="button button-icon" aria-label="Previous month">
              ‹
            </CalendarPrevious>
            <CalendarHeading class="calendar-title" />
            <CalendarNext class="button button-icon" aria-label="Next month">
              ›
            </CalendarNext>
          </div>
          <CalendarGrid class="calendar-grid">
            <CalendarWeekdays>
              {(index) => <CalendarWeekday index={index} class="calendar-weekday" />}
            </CalendarWeekdays>
            <CalendarWeeks>
              {(cell) => (
                <CalendarDay
                  value={cell.date}
                  class={["calendar-day", { "calendar-day-marked": marked().has(cell.date) }]}
                >
                  {Number(cell.date.slice(8))}
                </CalendarDay>
              )}
            </CalendarWeeks>
          </CalendarGrid>
        </Calendar>
      </PopoverContent>
    </Popover>
  );
}
