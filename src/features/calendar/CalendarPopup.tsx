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
} from "@ui-sdk/react/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { useEffect, useState } from "react";
import { datesWithEntry } from "../../entities/entries/finding";
import { todayIn } from "../../libraries/date";
import "./CalendarPopup.css";

interface Props {
  date: string;
  onPick: (date: string) => void;
}

const monthOf = (date: string) => date.slice(0, 7);

export function CalendarPopup({ date, onPick }: Props) {
  // The device's clock, because a date can be chosen without a connection. The server refuses a later one.
  const today = todayIn();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(date));
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const closed = new AbortController();
    const first = `${month}-01`;
    const range = { from: startOfMonth(first), to: endOfMonth(first) };
    datesWithEntry(range, closed.signal).then(
      (dates) => setMarked(new Set(dates)),
      // Without a connection the calendar still opens any day, only without marks.
      () => undefined,
    );
    return () => closed.abort();
  }, [open, month]);

  return (
    <Popover
      presentation="auto"
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setMonth(monthOf(date));
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger className="button button-icon" aria-label="Calendar">
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </PopoverTrigger>
      <PopoverContent
        className="calendar-popup"
        side="bottom"
        align="end"
        sideOffset={8}
        aria-label="Calendar"
      >
        <Calendar
          value={date}
          onValueChange={(picked) => {
            setOpen(false);
            if (typeof picked === "string" && picked !== date) {
              onPick(picked);
            }
          }}
          month={month}
          onMonthChange={setMonth}
          today={today}
          max={today}
          locale="en-US"
          weekStartsOn={0}
          weekdayFormat="short"
          monthFormat="short"
          showOutsideDays={false}
        >
          <div className="calendar-nav">
            <CalendarPrevious className="button button-icon" aria-label="Previous month">
              ‹
            </CalendarPrevious>
            <CalendarHeading className="calendar-title" />
            <CalendarNext className="button button-icon" aria-label="Next month">
              ›
            </CalendarNext>
          </div>
          <CalendarGrid className="calendar-grid">
            <CalendarWeekdays>
              {(index) => <CalendarWeekday index={index} className="calendar-weekday" />}
            </CalendarWeekdays>
            <CalendarWeeks>
              {(cell) => (
                <CalendarDay
                  value={cell.date}
                  className={
                    marked.has(cell.date) ? "calendar-day calendar-day-marked" : "calendar-day"
                  }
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
