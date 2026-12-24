import { exports } from "cloudflare:workers";
import { SyncRequest, TODAY } from "../src/entities/entries/protocol";
import { isEntryDate } from "../src/libraries/date";

export { Diary } from "./diary";

// Not "diary": that object holds the text written to try the first deploy.
const DIARY_NAME = "owner";

const refuse = (status: number, message: string) => new Response(message, { status });

export default {
  async fetch(request): Promise<Response> {
    // Access lets the owner's browser in even when another website sent the request.
    if (request.headers.get("sec-fetch-site") !== "same-origin") {
      return refuse(403, "Only the app may call this");
    }
    const { pathname } = new URL(request.url);
    const target = /^\/api\/entries\/([^/]+)$/.exec(pathname)?.[1];
    if (request.method !== "POST" || target === undefined) {
      return refuse(404, "Not found");
    }
    if (target !== TODAY && !isEntryDate(target)) {
      return refuse(400, "Not a date");
    }
    const body: unknown = await request.json().catch(() => undefined);
    if (!SyncRequest.allows(body)) {
      return refuse(400, "Not a sync request");
    }
    const reply = await exports.Diary.getByName(DIARY_NAME).sync(target, body);
    return Response.json(reply, { headers: { "cache-control": "no-store" } });
  },
} satisfies ExportedHandler;
