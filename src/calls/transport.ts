import * as v from "valibot";

export const ANSWER_TIMEOUT = 10_000;
// Not more: browsers refuse `keepalive` requests over 64 KiB, all that have no answer yet together.
const KEEPALIVE_BYTES = 60 * 1024;

let reportOutdated = () => {};

export function onOutdated(run: () => void) {
  reportOutdated = run;
}

export interface Options {
  signal?: AbortSignal;
  isLeaving?: boolean;
}

export async function call<T>(
  name: string,
  input: object,
  schema: v.GenericSchema<unknown, T>,
  { signal, isLeaving = false }: Options = {},
): Promise<T> {
  const body = JSON.stringify(input);
  const response = await fetch(`/api/${name}`, {
    // Not GET for what only reads: the text of a search would end up in logs with the URL, and one
    // method serves all calls.
    method: "POST",
    body,
    // Not only until the request fails: a connection can die without closing.
    signal: AbortSignal.any([AbortSignal.timeout(ANSWER_TIMEOUT), ...(signal ? [signal] : [])]),
    // Not followed: a redirect to the login page, on another website, fails like a lost connection.
    redirect: "manual",
    // Not for each request: one that never gets an answer would take up the limit, and the browser
    // would refuse to send the next ones.
    keepalive: isLeaving && new Blob([body]).size <= KEEPALIVE_BYTES,
  });
  const build = response.headers.get("uta-build");
  if (response.type === "opaqueredirect" || (build !== null && build !== BUILD_ID)) {
    reportOutdated();
    // Not read: the answer of another build can have another shape.
    throw new Error("The page is outdated");
  }
  if (!response.ok) {
    throw new Error(`The server answered ${response.status}`);
  }
  return v.parse(schema, await response.json());
}
