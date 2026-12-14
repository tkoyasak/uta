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
import { attrs, create } from "@stylexjs/stylex";
import { fetchEntryDates } from "../../../entities/entries/entries.functions";
import { colors, radii, shadows } from "../../../styles/tokens.stylex";
import { buttons } from "../../../styles/buttons";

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
      <PopoverTrigger {...attrs(buttons.base, buttons.icon)} aria-label="Calendar">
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
        {...attrs(styles.popup)}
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
          <div {...attrs(styles.nav)}>
            <CalendarPrevious {...attrs(buttons.base, buttons.icon)} aria-label="Previous month">
              ‹
            </CalendarPrevious>
            <CalendarHeading {...attrs(styles.title)} />
            <CalendarNext {...attrs(buttons.base, buttons.icon)} aria-label="Next month">
              ›
            </CalendarNext>
          </div>
          <CalendarGrid {...attrs(styles.grid)}>
            <CalendarWeekdays>
              {(index) => <CalendarWeekday index={index} {...attrs(styles.weekday)} />}
            </CalendarWeekdays>
            <CalendarWeeks>
              {(cell) => (
                <CalendarDay
                  value={cell.date}
                  {...attrs(
                    styles.day,
                    marked().has(cell.date) && styles.marked,
                    marked().has(cell.date) && cell.date === props.date && styles.markedSelected,
                  )}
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

const styles = create({
  popup: {
    padding: 12,
    borderColor: colors.line,
    borderRadius: {
      "[data-presentation='sheet']": `${radii.card} ${radii.card} 0 0`,
      default: radii.card,
    },
    borderStyle: "solid",
    borderWidth: 1,
    backgroundColor: colors.surface,
    boxShadow: shadows.popup,
    color: colors.fg,
    paddingBottom: {
      "[data-presentation='sheet']": "calc(env(safe-area-inset-bottom) + 12px)",
      default: 12,
    },
  },
  nav: {
    alignItems: "center",
    display: "flex",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  title: {
    margin: 0,
    fontSize: 17,
    fontWeight: 600,
  },
  grid: {
    marginInline: "auto",
    borderCollapse: "separate",
    borderSpacing: 2,
  },
  weekday: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: 500,
  },
  day: {
    padding: 0,
    borderRadius: "50%",
    outline: { default: null, ":focus-visible": `2px solid ${colors.fg}` },
    backgroundColor: {
      "[data-selected]": colors.fg,
      default: null,
      ":hover:not([data-disabled])": colors.line,
    },
    color: { "[data-disabled]": colors.muted, "[data-selected]": colors.bg, default: null },
    cursor: { "[data-disabled]": "default", default: "pointer" },
    fontVariantNumeric: "tabular-nums",
    fontWeight: { "[data-today]": 700, default: null },
    opacity: { "[data-disabled]": 0.4, default: null },
    outlineOffset: { default: null, ":focus-visible": -2 },
    position: "relative",
    textAlign: "center",
    height: 40,
    width: 40,
  },
  marked: {
    "::after": {
      borderRadius: "50%",
      backgroundColor: colors.accent,
      content: '""',
      position: "absolute",
      translate: "-50%",
      bottom: 5,
      height: 5,
      left: "50%",
      width: 5,
    },
  },
  markedSelected: {
    "::after": {
      backgroundColor: colors.bg,
    },
  },
});
