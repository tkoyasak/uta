import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import handler, { createServerEntry } from "@tanstack/solid-start/server-entry";
// Not left to TanStack, which loads the whole app during the first request, also for a function. The
// free plan gives a request 10 ms, and the start of a Worker 1 second.
import "./router";
import "./start";

// Not the default of 1 MiB: a line break counts twice in JSON, so that a text within the limit of
// `saveText` could be refused.
configureServerFunctionsServer({ bodySizeLimit: Infinity });

export default createServerEntry({
  async fetch(request) {
    const response = await handler.fetch(request);
    response.headers.set("cache-control", "no-store");
    response.headers.set("uta-build", BUILD_ID);
    return response;
  },
});
