import { isDate, todayInTokyo } from "../shared/date";

export const addressOf = (date: string) => (date === todayInTokyo() ? "/" : `/${date}`);

export function resolveAddress(): string {
  const today = todayInTokyo();
  const date = location.pathname.replaceAll(/^\/|\/$/g, "");
  if (isDate(date) && date < today) {
    return date;
  }
  // Not left at its date if it is today: a reload on the next day would open the old day.
  if (location.pathname !== "/") {
    history.replaceState(undefined, "", "/");
  }
  return today;
}

export function followAddress(open: (date: string) => void, signal: AbortSignal) {
  navigation.addEventListener(
    "navigate",
    (event) => {
      // Not a reload: that has to load the page itself again.
      if (event.canIntercept && event.navigationType !== "reload") {
        event.intercept({ handler: async () => open(resolveAddress()), focusReset: "manual" });
      }
    },
    { signal },
  );
}
