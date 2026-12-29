// Not in CalendarPopup.tsx: the server draws the page around it too, and the Worker would then load
// the calendar each time it starts.
export const focusCalendarTrigger = () =>
  document.querySelector<HTMLElement>(".calendar-trigger")?.focus();
