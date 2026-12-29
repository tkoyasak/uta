import { createFileRoute } from "@tanstack/solid-router";
import { formatDate, isDate } from "../diary/date";
import { EntryPage } from "../page/EntryPage";
import { redirectToToday } from "../page/redirect";

export const Route = createFileRoute("/{-$date}")({
  loader: {
    async handler({ params, context, abortController }) {
      const { date = "today" } = params;
      // Not in `beforeLoad`: on the first load, the release candidate then never shows today.
      if (date !== "today" && !isDate(date)) {
        throw redirectToToday();
      }
      const entry = await context.loading.load(date, abortController.signal);
      // Not left at its date if it is today: a reload on the next day would open the old day. Not
      // compared with the device's date: only the server says which day is today.
      if (entry.date > entry.today || date === entry.today) {
        throw redirectToToday();
      }
      return entry;
    },
    // Not in the background: the user could type on in the old entry meanwhile.
    staleReloadMode: "blocking",
  },
  // Not left to `staleTime`: for a date that the user goes back to before the next one has loaded,
  // the router looks at it only if the address is spelled as before. With a slash at its end, the
  // entry would be the first one again, without what was saved.
  shouldReload: true,
  head({ params, loaderData }) {
    const date = loaderData?.date ?? params.date;
    return {
      meta: [{ title: date !== undefined && isDate(date) ? `${formatDate(date)} · Uta` : "Uta" }],
    };
  },
  gcTime: 0,
  pendingMs: 0,
  pendingMinMs: 0,
  component: EntryPage,
});
