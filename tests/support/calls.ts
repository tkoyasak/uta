// Written out, not taken from the build: a tab from before a deploy goes on calling these addresses.
const ADDRESS = {
  fetchEntry: "/api/data/fetchEntry-9e2e8c76",
  storeEntry: "/api/data/storeEntry-9e2e8c76",
  fetchDates: "/api/data/fetchDates-9e2e8c76",
  findEntries: "/api/data/findEntries-9e2e8c76",
} as const;

export const READS = ["fetchEntry", "fetchDates"] as const;
export const WRITES = ["storeEntry", "findEntries"] as const;

type Read = (typeof READS)[number];
type Write = (typeof WRITES)[number];

const inQuery = (args: Array<unknown>) => `?args=${encodeURIComponent(JSON.stringify(args))}`;

// Solid's name for plain JSON, in a request and in an answer.
export const AS_JSON = { "x-server-function-format": "8" };

const OWN_PAGE = { "sec-fetch-site": "same-origin" };

// For the browser tests, to hold back or count what the page asks for.
export const anyCall = (name: Read | Write) => `**${ADDRESS[name]}*`;
export const entryCall = (date: string) => `**${reading("fetchEntry", [date])[0]}`;

export function dateIn(url: string): string {
  const args: unknown = JSON.parse(new URL(url).searchParams.get("args") ?? "[]");
  return Array.isArray(args) ? String(args[0]) : "";
}

export function reading(
  name: Read,
  args: Array<unknown>,
  headers: Record<string, string> = OWN_PAGE,
): [string, RequestInit] {
  return [ADDRESS[name] + inQuery(args), { headers }];
}

export function sending(
  name: Write,
  args: Array<unknown>,
  headers: Record<string, string> = OWN_PAGE,
): [string, RequestInit] {
  return [
    ADDRESS[name],
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", ...AS_JSON },
      body: JSON.stringify(args),
    },
  ];
}
