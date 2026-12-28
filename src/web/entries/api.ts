import { hc } from "hono/client";
import type { InferRequestType, InferResponseType } from "hono/client";
import type { Api } from "../../api/app";

const { api } = hc<Api>("/", {
  // Not followed: otherwise a redirect to a login page on another website fails like a lost
  // connection.
  fetch: (url: RequestInfo | URL, init?: RequestInit) =>
    fetch(url, { ...init, redirect: "manual" }),
});

export type LoadedEntry = InferResponseType<(typeof api.entries)[":date"]["$get"], 200>;
export type Refusal = InferResponseType<(typeof api.entries)[":date"]["$put"], 409>;
export type FoundPage = InferResponseType<typeof api.search.$post, 200>;

export type Save = InferRequestType<(typeof api.entries)[":date"]["$put"]>["json"];

// Not more: browsers refuse a `keepalive` request with more than 64 KiB.
const KEEPALIVE_BYTES = 60 * 1024;

declare global {
  var firstEntry: { date: string; answer: Promise<LoadedEntry> } | undefined;
}

// Not kept after the first call: a retry or a refresh wants a new answer.
function takeFirstEntry(date: string) {
  const first = globalThis.firstEntry;
  globalThis.firstEntry = undefined;
  return first?.date === date ? first.answer.catch(() => undefined) : undefined;
}

export async function loadEntry(date: string, signal?: AbortSignal): Promise<LoadedEntry> {
  const early = await takeFirstEntry(date);
  if (early !== undefined) {
    return early;
  }
  const answer = await api.entries[":date"].$get(
    { param: { date } },
    { init: { ...only(signal) } },
  );
  if (answer.status !== 200) {
    throw unexpected(answer);
  }
  return answer.json();
}

export async function saveEntry(
  date: string,
  save: Save,
  { leaving = false } = {},
): Promise<Refusal | undefined> {
  const keepalive =
    leaving && new TextEncoder().encode(JSON.stringify(save)).length <= KEEPALIVE_BYTES;
  const answer = await api.entries[":date"].$put(
    { param: { date }, json: save },
    { init: { keepalive } },
  );
  if (answer.status === 200) {
    return undefined;
  }
  if (answer.status === 409) {
    return answer.json();
  }
  throw unexpected(answer);
}

export async function loadDates(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<Array<string>> {
  const answer = await api.dates.$get({ query: { from, to } }, { init: { ...only(signal) } });
  if (answer.status !== 200) {
    throw unexpected(answer);
  }
  return answer.json();
}

export async function searchEntries(
  text: string,
  before?: string,
  signal?: AbortSignal,
): Promise<FoundPage> {
  const answer = await api.search.$post(
    { json: before === undefined ? { text } : { text, before } },
    { init: { ...only(signal) } },
  );
  if (answer.status !== 200) {
    throw unexpected(answer);
  }
  return answer.json();
}

const only = (signal: AbortSignal | undefined) => (signal === undefined ? null : { signal });

export const OUTDATED = "uta:outdated";

function unexpected({ status }: { status: number }) {
  // A redirect that is not followed has the status 0.
  if (status === 0 || status === 400 || status === 404 || status === 405) {
    globalThis.dispatchEvent(new Event(OUTDATED));
  }
  return new Error(`The server answered ${status}`);
}
