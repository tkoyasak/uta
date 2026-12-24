import { exports } from "cloudflare:workers";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { DatesRequest, SearchRequest, SyncRequest, TODAY } from "../src/entities/entries/protocol";
import { isEntryDate } from "../src/libraries/date";

export { Diary } from "./diary";

// Not "diary": that object holds the text written to try the first deploy.
const DIARY_NAME = "owner";
const diary = () => exports.Diary.getByName(DIARY_NAME);

const app = new Hono();

// Not hono/csrf: it lets GET through, and any POST whose body is not a form.
app.use(async (c, next) => {
  // Access lets the owner's browser in even when another website sent the request.
  if (c.req.header("sec-fetch-site") !== "same-origin") {
    return c.text("Only the app may call this", 403);
  }
  c.header("cache-control", "no-store");
  return next();
});

// Reading is a POST too: in a URL, the text of a search would end up in logs.
// Not defineHandler of hono/handler: 5.0.3 mistypes ArkType's checks and awaits no Durable Object call by itself.
app.post(
  "/api/entries/:target",
  validator("json", (body: unknown, c) =>
    SyncRequest.allows(body) ? body : c.text("Not a sync request", 400),
  ),
  async (c) => {
    const target = c.req.param("target");
    if (target !== TODAY && !isEntryDate(target)) {
      return c.text("Not a date", 400);
    }
    return c.json(await diary().sync(target, c.req.valid("json")));
  },
);
app.post(
  "/api/dates",
  validator("json", (body: unknown, c) =>
    DatesRequest.allows(body) ? body : c.text("Not a range of dates", 400),
  ),
  async (c) => c.json(await diary().dates(c.req.valid("json"))),
);
app.post(
  "/api/search",
  validator("json", (body: unknown, c) =>
    SearchRequest.allows(body) ? body : c.text("Not a search", 400),
  ),
  async (c) => c.json(await diary().search(c.req.valid("json"))),
);

export default app;
