import {
  configureServerFunctionsClient,
  decodeResponse,
  invoke,
} from "@solidjs/web/server-functions/client";
import { fetchDates, fetchEntry, findEntries, storeEntry } from "../../api/functions";

export type LoadedEntry = Awaited<ReturnType<typeof fetchEntry>>;
export type FoundPage = Awaited<ReturnType<typeof findEntries>>;
type SaveOutcome = Awaited<ReturnType<typeof storeEntry>>;
export type Refusal = Extract<SaveOutcome, { saved: false }>["refusedBy"];

export type Save = Parameters<typeof storeEntry>[1];

// Not more: browsers refuse a `keepalive` request with more than 64 KiB.
const KEEPALIVE_BYTES = 60 * 1024;

export const OUTDATED = "uta:outdated";

configureServerFunctionsClient({
  async fetch(url, init) {
    // Not followed: otherwise a redirect to a login page on another website fails like a lost
    // connection.
    const answer = await fetch(url, { ...init, redirect: "manual" });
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
    ? first.answer.then((answer) => decodeResponse<LoadedEntry>(answer)).catch(() => undefined)
    : undefined;
}

export async function loadEntry(date: string, signal?: AbortSignal): Promise<LoadedEntry> {
  return (await takeFirstEntry(date)) ?? invoke(fetchEntry, only(signal), date);
}

export async function saveEntry(
  date: string,
  save: Save,
  { leaving = false } = {},
): Promise<Refusal | undefined> {
  const keepalive =
    leaving && new TextEncoder().encode(JSON.stringify([date, save])).length <= KEEPALIVE_BYTES;
  const outcome = await invoke(storeEntry, { keepalive }, date, save);
  return outcome.saved ? undefined : outcome.refusedBy;
}

export const loadDates = (from: string, to: string, signal?: AbortSignal) =>
  invoke(fetchDates, only(signal), from, to);

export const searchEntries = (text: string, before?: string, signal?: AbortSignal) =>
  before === undefined
    ? invoke(findEntries, only(signal), text)
    : invoke(findEntries, only(signal), text, before);

const only = (signal: AbortSignal | undefined) => (signal === undefined ? {} : { signal });

function unexpected({ status }: { status: number }) {
  // A redirect that is not followed has the status 0.
  if (status === 0 || status === 400 || status === 404 || status === 405) {
    globalThis.dispatchEvent(new Event(OUTDATED));
  }
  return new Error(`The server answered ${status}`);
}
