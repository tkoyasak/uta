import { ClientOnly, createFileRoute } from "@tanstack/solid-router";
import { App } from "../page/App";
import { redirectToToday } from "../page/redirect";
import { isDate, todayInTokyo } from "../shared/date";

export const Route = createFileRoute("/{-$date}")({
  beforeLoad({ params: { date } }) {
    // Not left at its date if it is today: a reload on the next day would open the old day.
    if (date !== undefined && (!isDate(date) || date >= todayInTokyo())) {
      throw redirectToToday();
    }
    return { date: date ?? todayInTokyo() };
  },
  // Not from the address: the page that the build draws would hold the date of that day.
  head: ({ match }) => ({
    meta: [{ title: "date" in match.context ? `${match.context.date} – Uta` : "Uta" }],
  }),
  component: () => (
    // Not `App` alone, although the server never draws it: the Worker would then load the editor each
    // time it starts.
    <ClientOnly>
      <App />
    </ClientOnly>
  ),
});
