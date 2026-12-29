import { createFileRoute } from "@tanstack/solid-router";
import { redirectToToday } from "../page/redirect";

// Not `notFoundComponent`: the page that the server drew waits for a date, and hydrating it as
// another page breaks it.
export const Route = createFileRoute("/$")({
  loader() {
    throw redirectToToday();
  },
});
