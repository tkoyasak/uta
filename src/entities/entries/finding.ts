import { DatesReply, SearchReply } from "../../../shared/protocol";
import type { DatesRequest, SearchRequest } from "../../../shared/protocol";

const PATIENCE = 10_000;

async function ask<Reply>(
  path: string,
  request: unknown,
  read: (reply: unknown) => Reply,
  signal: AbortSignal,
): Promise<Reply> {
  const response = await fetch(path, {
    method: "POST",
    body: JSON.stringify(request),
    headers: { "content-type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]),
  });
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`);
  }
  return read(await response.json());
}

export const datesWithEntry = (request: DatesRequest, signal: AbortSignal) =>
  ask("/api/dates", request, (reply) => DatesReply.assert(reply), signal);

export const searchBodies = (request: SearchRequest, signal: AbortSignal) =>
  ask("/api/search", request, (reply) => SearchReply.assert(reply), signal);
