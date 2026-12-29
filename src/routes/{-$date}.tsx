import { createFileRoute } from "@tanstack/solid-router";
import { formatDate, isDate } from "../diary/date";
import { EntryPage } from "../page/EntryPage";
import { toToday } from "../page/loading";

export const Route = createFileRoute("/{-$date}")({
  async loader({ params, context, abortController }) {
    const { date = "today" } = params;
    // Not in `beforeLoad`: on the first load, the release candidate then never shows today.
    if (date !== "today" && !isDate(date)) {
      throw toToday();
    }
    const entry = await context.loading.load(date, abortController.signal);
    // Not compared with the device's date: only the server says which day is today.
    if (entry.date > entry.today) {
      throw toToday();
    }
    return entry;
  },
  head({ params, loaderData }) {
    const date = loaderData?.date ?? params.date;
    return {
      meta: [{ title: date !== undefined && isDate(date) ? `${formatDate(date)} · Uta` : "Uta" }],
    };
  },
  // Not loaded again by the router: the writer keeps up with the server, also under unsaved text.
  staleTime: Infinity,
  gcTime: 0,
  pendingMs: 0,
  pendingMinMs: 0,
  component: EntryPage,
});
