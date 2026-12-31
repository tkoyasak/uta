export const ANSWER_TIMEOUT = 10_000;
// Not more: browsers refuse `keepalive` requests over 64 KiB, all that have no answer yet together.
const KEEPALIVE_BYTES = 60 * 1024;

let reportOutdated = () => {};

export function onOutdated(run: () => void) {
  reportOutdated = run;
}

// The signals of the requests that have to outlive their page. Not an option of the call: the release
// candidate passes nothing on to `send` but the signal.
export const lasting = new WeakSet<AbortSignal>();

export async function send(address: string, init: RequestInit): Promise<Response> {
  const { body, signal } = init;
  const isLasting = signal ? lasting.has(signal) : false;
  const response = await fetch(address, {
    ...init,
    // Not only until the request fails: a connection can die without closing.
    signal: AbortSignal.any([AbortSignal.timeout(ANSWER_TIMEOUT), ...(signal ? [signal] : [])]),
    // Not followed: a redirect to the login page, on another website, fails like a lost connection.
    redirect: "manual",
    // Not for each request: one that never gets an answer would take up the limit, and the browser
    // would refuse to send the next ones.
    keepalive: isLasting && typeof body === "string" && new Blob([body]).size <= KEEPALIVE_BYTES,
  });
  const build = response.headers.get("uta-build");
  if (response.type === "opaqueredirect" || (build !== null && build !== BUILD_ID)) {
    reportOutdated();
    // Not read: the answer of another build can have another shape.
    throw new Error("The page is outdated");
  }
  return response;
}
