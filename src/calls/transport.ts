// Not more: browsers refuse `keepalive` requests over 64 KiB, all that have no answer yet together.
const KEEPALIVE_BYTES = 60 * 1024;

// What a page from before a deploy is answered, or a page without a login. A redirect that is not
// followed has the status 0.
const OUTDATED_STATUSES = new Set([0, 400, 404, 405]);

const outdated = new EventTarget();

export function onOutdated(run: () => void, signal: AbortSignal) {
  outdated.addEventListener("outdated", run, { signal });
}

export function reportOutdated() {
  outdated.dispatchEvent(new Event("outdated"));
}

let isLasting = false;

// For a request that has to outlive its page. Not an option of the call: the release candidate drops
// it. The call reaches `send` before the timer runs.
export function lasting<T>(call: () => T): T {
  isLasting = true;
  setTimeout(() => {
    isLasting = false;
  });
  return call();
}

export async function send(address: string, init: RequestInit): Promise<Response> {
  const { body } = init;
  const response = await fetch(address, {
    ...init,
    // Not followed: a redirect to the login page, on another website, fails like a lost connection.
    redirect: "manual",
    // Not for each request: one that never gets an answer would take up the limit, and the browser
    // would refuse to send the next ones.
    keepalive: isLasting && typeof body === "string" && new Blob([body]).size <= KEEPALIVE_BYTES,
  });
  if (OUTDATED_STATUSES.has(response.status)) {
    reportOutdated();
  }
  return response;
}
