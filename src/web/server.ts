import handler, { createServerEntry } from "@tanstack/solid-start/server-entry";
import * as functions from "../api/functions";
import "../api/setup";

const known = new Set(Object.values(functions).map(({ url }) => url));

export default createServerEntry({
  fetch(request) {
    const { pathname } = new URL(request.url);
    // Not left to TanStack: it answers 500 for a function that is gone, as if the database had
    // failed. A tab from before a deploy would then keep asking and never reload.
    return pathname.startsWith("/api/") && !known.has(pathname.replace("/api/data/", "/api/"))
      ? new Response(null, { status: 404, headers: { "cache-control": "no-store" } })
      : handler.fetch(request);
  },
});
