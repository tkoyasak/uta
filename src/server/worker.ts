import * as v from "valibot";
import { DateSchema, load, save, SaveSchema } from "./entries";
import { datesWithText, MonthSchema, searchEntries, SearchSchema } from "./finding";

const failWith = (status: number) => new Response(null, { status });

async function answer(request: Request, db: D1Database): Promise<Response> {
  // Not left to Cloudflare Access: its cookie goes along with calls from another website too.
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return failWith(403);
  }
  switch (`${request.method} ${new URL(request.url).pathname}`) {
    case "POST /api/loadText": {
      const { date } = v.parse(v.object({ date: DateSchema }), await request.json());
      return Response.json(await load(db, date));
    }
    case "POST /api/saveText": {
      const { date, text } = v.parse(SaveSchema, await request.json());
      return Response.json(await save(db, date, text));
    }
    case "POST /api/findDates": {
      const { month } = v.parse(v.object({ month: MonthSchema }), await request.json());
      return Response.json(await datesWithText(db, month));
    }
    case "POST /api/findEntries":
      return Response.json(await searchEntries(db, v.parse(SearchSchema, await request.json())));
    default:
      return failWith(404);
  }
}

function refuse(error: unknown): Response {
  if (v.isValiError(error) || error instanceof SyntaxError) {
    return failWith(400);
  }
  // Not answered: Cloudflare logs what is thrown.
  throw error;
}

export default {
  async fetch(request, { DB }) {
    const response = await answer(request, DB).catch(refuse);
    response.headers.set("cache-control", "no-store");
    response.headers.set("uta-build", BUILD_ID);
    return response;
  },
} satisfies ExportedHandler<Cloudflare.Env>;
