import type {
  fetchDates,
  fetchEntry,
  findEntries,
  saveEntry,
} from "../../src/diary/diary.functions";

// What a page of this version sends. Written out, not left to TanStack: a tab from before a deploy
// goes on sending it.
interface Calls {
  fetchEntry: typeof fetchEntry;
  saveEntry: typeof saveEntry;
  fetchDates: typeof fetchDates;
  findEntries: typeof findEntries;
}

export type Name = keyof Calls;
type Input<N extends Name> = Parameters<Calls[N]>[0]["data"];
export type Answer<N extends Name> = Awaited<ReturnType<Calls[N]>>;

const OWN_PAGE = { "sec-fetch-site": "same-origin" };

export const addressOf = (name: Name) => `/_serverFn/data/${name}`;

export function request<N extends Name>(
  name: N,
  data: Input<N> | object,
  {
    at = addressOf(name),
    headers = OWN_PAGE,
  }: { at?: string; headers?: Record<string, string> } = {},
): [string, RequestInit] {
  if (name === "fetchEntry" || name === "fetchDates") {
    const args = encodeURIComponent(JSON.stringify([{ method: "GET", data }]));
    return [`${at}?args=${args}`, { headers }];
  }
  return [
    at,
    {
      method: "POST",
      headers: {
        ...headers,
        "content-type": "application/json",
        // Solid's name for plain JSON.
        "x-server-function-format": "8",
      },
      body: JSON.stringify([{ method: "POST", data }]),
    },
  ];
}

export async function answerOf<N extends Name>(_: N, response: Response): Promise<Answer<N>> {
  if (!response.ok) {
    throw new Error(`The server answered ${response.status}`);
  }
  return (await response.json<{ result: Answer<N> }>()).result;
}
