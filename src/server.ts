import handler, { createServerEntry } from "@tanstack/solid-start/server-entry";
import { type } from "arktype";
import { exports } from "cloudflare:workers";
import { Hono } from "hono";
import { yRoute } from "y-durableobjects";
import { VersionBody } from "./entities/entries/entries";
import { recordVersion } from "./entities/entries/entries.server";
import { isSyncableDate, todayIn } from "./libraries/date";
import { isSameOrigin } from "./libraries/origin";

export { EntryDocument } from "./entities/entries/document.server";

const sync = new Hono();

sync.use(async (c, next) => {
  if (!isSameOrigin(c.req.raw)) {
    return c.text("Forbidden", 403);
  }
  await next();
});
sync.use("/:date/*", async (c, next) => {
  if (!isSyncableDate(c.req.param("date"), todayIn())) {
    return c.text("Not found", 404);
  }
  await next();
});

sync.get("/:date/stored", async (c) =>
  c.json(await exports.EntryDocument.getByName(c.req.param("date")).stored()),
);

sync.post("/:date/versions", async (c) => {
  const body = VersionBody(await c.req.text());
  // oxlint-disable-next-line @nkzw/no-instanceof -- ArkType documents `instanceof type.errors` as the check for a failed call.
  if (body instanceof type.errors) {
    return c.text(body.summary, 400);
  }
  await recordVersion(c.req.param("date"), body, "device", new Date());
  return c.body(null, 204);
});

sync.route(
  "/",
  yRoute(() => exports.EntryDocument),
);

const app = new Hono();
app.route("/sync", sync);

export default createServerEntry({
  fetch(request, opts) {
    if (new URL(request.url).pathname.startsWith("/sync/")) {
      return app.fetch(request);
    }
    return handler.fetch(request, opts);
  },
});
