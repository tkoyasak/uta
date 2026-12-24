import { exports } from "cloudflare:workers";
import { DatesRequest, SearchRequest, SyncRequest, TODAY } from "../src/entities/entries/protocol";
import { isEntryDate } from "../src/libraries/date";

export { Diary } from "./diary";

// Not "diary": that object holds the text written to try the first deploy.
const DIARY_NAME = "owner";

const refuse = (status: number, message: string) => new Response(message, { status });
const answer = (reply: unknown) =>
  Response.json(reply, { headers: { "cache-control": "no-store" } });

export default {
  async fetch(request): Promise<Response> {
    // Access lets the owner's browser in even when another website sent the request.
    if (request.headers.get("sec-fetch-site") !== "same-origin") {
      return refuse(403, "Only the app may call this");
    }
    // Reading is a POST too: in a URL, the text of a search would end up in logs.
    if (request.method !== "POST") {
      return refuse(404, "Not found");
    }
    const { pathname } = new URL(request.url);
    const body: unknown = await request.json().catch(() => undefined);
    const diary = exports.Diary.getByName(DIARY_NAME);

    const target = /^\/api\/entries\/([^/]+)$/.exec(pathname)?.[1];
    if (target !== undefined) {
      if (target !== TODAY && !isEntryDate(target)) {
        return refuse(400, "Not a date");
      }
      return SyncRequest.allows(body)
        ? answer(await diary.sync(target, body))
        : refuse(400, "Not a sync request");
    }
    if (pathname === "/api/dates") {
      return DatesRequest.allows(body)
        ? answer(await diary.dates(body))
        : refuse(400, "Not a range of dates");
    }
    if (pathname === "/api/search") {
      return SearchRequest.allows(body)
        ? answer(await diary.search(body))
        : refuse(400, "Not a search");
    }
    return refuse(404, "Not found");
  },
} satisfies ExportedHandler;
