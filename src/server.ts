import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import handler, { createServerEntry } from "@tanstack/solid-start/server-entry";
import { fetchDates, fetchEntry, findEntries, saveEntry } from "./diary/diary.functions";
// Not left to TanStack, which loads the whole app during the first request, also for a function. The
// free plan gives a request 10 ms, and the start of a Worker 1 second.
import "./router";
import "./start";

// Not the default of 1 MiB: a line break counts twice in JSON, so that a text within the limit of
// `saveEntry` could be refused.
configureServerFunctionsServer({ bodySizeLimit: Infinity });

const functionPaths = new Set(
  // Not `url` as it is: that is the address for a form, and the page calls the one under `/data/`.
  [fetchEntry, saveEntry, fetchDates, findEntries].map(({ url }) =>
    url.replace("/_serverFn/", "/_serverFn/data/"),
  ),
);

export default createServerEntry({
  fetch(request) {
    const { pathname } = new URL(request.url);
    // Not left to TanStack: it answers 500 for a function that is gone, as if the database had
    // failed, and a page from before a deploy would ask for it forever.
    return pathname.startsWith("/_serverFn/") && !functionPaths.has(pathname)
      ? new Response(null, { status: 404, headers: { "cache-control": "no-store" } })
      : handler.fetch(request);
  },
});
