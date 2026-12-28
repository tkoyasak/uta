import {
  configureServerFunctionsClient,
  decodeResponse,
} from "@solidjs/web/server-functions/client";
import { fetchDates, fetchEntry, findEntries, storeEntry } from "../../api/functions";

export type LoadedEntry = Awaited<ReturnType<typeof fetchEntry>>;
export type FoundPage = Awaited<ReturnType<typeof findEntries>>;
type SaveOutcome = Awaited<ReturnType<typeof storeEntry>>;
export type Refusal = Extract<SaveOutcome, { saved: false }>["refusedBy"];

export type Save = Omit<Parameters<typeof storeEntry>[0]["data"], "date">;

// Not more: browsers refuse a `keepalive` request with more than 64 KiB.
const KEEPALIVE_BYTES = 60 * 1024;

export const OUTDATED = "uta:outdated";

const leavingSaves = new Set<string>();

// Not the `fetch` that a call takes: the release candidate for Solid drops it.
configureServerFunctionsClient({
  async fetch(url, init) {
    const { body } = init;
    // Found by its version: for the same reason, a call cannot say that the page is leaving.
    const keepalive =
      typeof body === "string" &&
      [...leavingSaves].some((version) => body.includes(version)) &&
      new TextEncoder().encode(body).length <= KEEPALIVE_BYTES;
    // Not followed: otherwise a redirect to a login page on another website fails like a lost
    // connection.
    const answer = await fetch(url, { ...init, keepalive, redirect: "manual" });
    // Not left to the transport: it takes an answer without its own header for a value.
    if (answer.status !== 200) {
      throw unexpected(answer);
    }
    return answer;
  },
});

declare global {
  var firstEntry: { date: string; answer: Promise<Response> } | undefined;
}

// Not kept after the first call: a retry or a refresh wants a new answer.
function takeFirstEntry(date: string) {
  const first = globalThis.firstEntry;
  globalThis.firstEntry = undefined;
  return first?.date === date
    ? first.answer
        .then((answer) => decodeResponse<{ result: LoadedEntry }>(answer))
        .then((sent) => sent?.result)
        .catch(() => undefined)
    : undefined;
}

export async function loadEntry(date: string, signal?: AbortSignal): Promise<LoadedEntry> {
  return (await takeFirstEntry(date)) ?? fetchEntry({ data: date, ...only(signal) });
}

export async function saveEntry(
  date: string,
  save: Save,
  { leaving = false } = {},
): Promise<Refusal | undefined> {
  if (leaving) {
    leavingSaves.add(save.version);
  }
  try {
    const outcome = await storeEntry({ data: { date, ...save } });
    return outcome.saved ? undefined : outcome.refusedBy;
  } finally {
    leavingSaves.delete(save.version);
  }
}

export const loadDates = (from: string, to: string, signal?: AbortSignal) =>
  fetchDates({ data: { from, to }, ...only(signal) });

export const searchEntries = (text: string, before?: string, signal?: AbortSignal) =>
  findEntries({
    data: before === undefined ? { text } : { text, before },
    ...only(signal),
  });

const only = (signal: AbortSignal | undefined) => (signal === undefined ? null : { signal });

function unexpected({ status }: { status: number }) {
  // A redirect that is not followed has the status 0.
  if (status === 0 || status === 400 || status === 404 || status === 405) {
    globalThis.dispatchEvent(new Event(OUTDATED));
  }
  return new Error(`The server answered ${status}`);
}
