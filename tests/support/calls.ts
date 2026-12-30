import type { findDates, findEntries, loadText, saveText } from "../../src/calls/functions";

interface Calls {
  loadText: typeof loadText;
  saveText: typeof saveText;
  findDates: typeof findDates;
  findEntries: typeof findEntries;
}

export type Name = keyof Calls;
type Input<N extends Name> = Parameters<Calls[N]>[0];
export type Answer<N extends Name> = Awaited<ReturnType<Calls[N]>>;

export const OWN_PAGE = { "sec-fetch-site": "same-origin" };

export const request = <N extends Name>(
  name: N,
  input: Input<N> | object,
  headers: Record<string, string> = OWN_PAGE,
): [string, RequestInit] => [
  `/api/${name}`,
  { method: "POST", headers, body: JSON.stringify(input) },
];

export async function answerOf<N extends Name>(_: N, response: Response): Promise<Answer<N>> {
  if (!response.ok) {
    throw new Error(`The server answered ${response.status}`);
  }
  return response.json<Answer<N>>();
}
