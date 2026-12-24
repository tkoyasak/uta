import { exports } from "cloudflare:workers";
import { arktypeValidator } from "@hono/arktype-validator";
import { type } from "arktype";
import { Hono } from "hono";
import {
  DatesRequest,
  SearchRequest,
  SyncRequest,
  SyncTarget,
} from "../src/entities/entries/protocol";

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
  arktypeValidator("param", type({ target: SyncTarget })),
  arktypeValidator("json", SyncRequest),
  async (c) => c.json(await diary().sync(c.req.valid("param").target, c.req.valid("json"))),
);
app.post("/api/dates", arktypeValidator("json", DatesRequest), async (c) =>
  c.json(await diary().dates(c.req.valid("json"))),
);
app.post("/api/search", arktypeValidator("json", SearchRequest), async (c) =>
  c.json(await diary().search(c.req.valid("json"))),
);

export default app;
