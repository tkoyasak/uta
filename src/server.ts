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

const functions = new Set([fetchEntry, saveEntry, fetchDates, findEntries].map(({ url }) => url));

export default createServerEntry({
  fetch(request) {
    const path = new URL(request.url).pathname.replace("/api/data/", "/api/");
    // Not left to TanStack: it answers 500 for a function that is gone, as if the database had
    // failed, and a page from before a deploy would ask for it forever.
    return path.startsWith("/api/") && !functions.has(path)
      ? new Response(null, { status: 404, headers: { "cache-control": "no-store" } })
      : handler.fetch(request);
  },
});
