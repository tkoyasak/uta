import { hc } from "hono/client";
import type { InferResponseType } from "hono/client";
import type { Api } from "../../worker/index";

const { api } = hc<Api>("/", {
  // Followed, a redirect to a login page on another website fails like a lost connection.
  fetch: (url: RequestInfo | URL, init?: RequestInit) =>
    fetch(url, { ...init, redirect: "manual" }),
});

export type LoadedEntry = InferResponseType<(typeof api.entries)[":date"]["$get"], 200>;
export type Refusal = InferResponseType<(typeof api.entries)[":date"]["$put"], 409>;
export type FoundPage = InferResponseType<typeof api.search.$post, 200>;

export interface Save {
  body: string;
  version: string;
  /** Every version that `body` is known to build on. */
  replaces: Array<string>;
}

/** Browsers refuse a `keepalive` request with more than 64 KiB. */
const KEEPALIVE_BYTES = 60 * 1024;

declare global {
  /** The request that the script in index.html made before this code had loaded. */
  var firstEntry: { date: string; answer: Promise<LoadedEntry> } | undefined;
}

/** The early answer for `date`, only to the first call: a retry or a refresh wants a new one. */
function takeFirstEntry(date: string) {
  const first = globalThis.firstEntry;
  globalThis.firstEntry = undefined;
  return first?.date === date ? first.answer.catch(() => undefined) : undefined;
}

/** `date` may be "today": the server's clock knows which day that is. */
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

/** Resolves to `undefined` once stored, or to the server's entry that refused the save. */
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

/** The dates that have an entry, `from` and `to` included. */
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

/** One page of matches, newest first. For the next one, pass the last match's date as `before`. */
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

/**
 * Fired when the API does not accept what this page asks, as after a new version was deployed, or
 * when something in front of it redirects instead, as Cloudflare Access does.
 */
export const OUTDATED = "uta:outdated";

function unexpected({ status }: { status: number }) {
  // A redirect that is not followed has the status 0.
  if (status === 0 || status === 400 || status === 404 || status === 405) {
    globalThis.dispatchEvent(new Event(OUTDATED));
  }
  return new Error(`The server answered ${status}`);
}
