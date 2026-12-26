import { lazy } from "solid-js";

export const CalendarPopup = lazy(() => import("./features/calendar/CalendarPopup"));
export const CommandPalette = lazy(() => import("./features/palette/CommandPalette"));

export const loadParts = () => Promise.all([CalendarPopup.preload(), CommandPalette.preload()]);
