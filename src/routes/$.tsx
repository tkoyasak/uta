import { createFileRoute } from "@tanstack/solid-router";
import { toToday } from "../page/loading";

// Not `notFoundComponent`: the page that the server drew waits for a date, and hydrating it as
// another page breaks it.
export const Route = createFileRoute("/$")({
  loader() {
    throw toToday();
  },
});
