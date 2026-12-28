// Written out, not taken from the build: a tab from before a deploy goes on calling these addresses.
const ADDRESS = {
  fetchEntry: "/api/data/fetchEntry",
  storeEntry: "/api/data/storeEntry",
  fetchDates: "/api/data/fetchDates",
  findEntries: "/api/data/findEntries",
} as const;

export const READS = ["fetchEntry", "fetchDates"] as const;
export const WRITES = ["storeEntry", "findEntries"] as const;

type Read = (typeof READS)[number];
type Write = (typeof WRITES)[number];

const envelope = (method: string, data: unknown) => JSON.stringify([{ method, data }]);

// Solid's name for plain JSON, in a request and in an answer.
export const AS_JSON = { "x-server-function-format": "8" };

const OWN_PAGE = { "sec-fetch-site": "same-origin" };

// For the browser tests, to hold back or count what the page asks for.
export const anyCall = (name: Read | Write) => `**${ADDRESS[name]}*`;
export const entryCall = (date: string) => `**${reading("fetchEntry", date)[0]}`;

export const dateIn = (url: string) =>
  /"data":"([^"]+)"/.exec(new URL(url).searchParams.get("args") ?? "")?.[1] ?? "";

export function reading(
  name: Read,
  data: unknown,
  headers: Record<string, string> = OWN_PAGE,
): [string, RequestInit] {
  return [`${ADDRESS[name]}?args=${encodeURIComponent(envelope("GET", data))}`, { headers }];
}

export function sending(
  name: Write,
  data: unknown,
  headers: Record<string, string> = OWN_PAGE,
): [string, RequestInit] {
  return [
    ADDRESS[name],
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", ...AS_JSON },
      body: envelope("POST", data),
    },
  ];
}
