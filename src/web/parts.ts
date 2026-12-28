import { lazy } from "solid-js";
import { keepAsking } from "./entries/keep-asking";

// Never rejects: otherwise one lost connection would leave the part dead while the page lives.
const untilLoaded = <T>(load: () => Promise<T>) =>
  new Promise<T>((resolve) => {
    keepAsking(load, resolve);
  });

export const CalendarPopup = lazy(() =>
  untilLoaded(() => import("./features/calendar/CalendarPopup")),
);
export const CommandPalette = lazy(() =>
  untilLoaded(() => import("./features/palette/CommandPalette")),
);

export function loadParts() {
  void CalendarPopup.preload();
  void CommandPalette.preload();
}
