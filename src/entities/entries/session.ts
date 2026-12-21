import { createSignal } from "solid-js";
import { todayIn } from "../../libraries/date";

export type Session = "open" | "lapsed";

// Access answers a lapsed session with a redirect to its login page, which a fetch with
// `redirect: "manual"` sees as an opaque redirect; a plain fetch would follow it and fail like the
// network does.
export function sessionOf(response: Pick<Response, "type" | "status">): Session {
  return response.type === "opaqueredirect" || response.status === 401 || response.status === 403
    ? "lapsed"
    : "open";
}

const [session, setSession] = createSignal<Session>("open");

export { session };

export function sessionOpened(): void {
  setSession("open");
}

const PROBE_INTERVAL_MS = 10_000;
let lastProbe = 0;

export async function probeSession(): Promise<void> {
  if (Date.now() - lastProbe < PROBE_INTERVAL_MS) {
    return;
  }
  lastProbe = Date.now();
  const response = await fetch(`/sync/${todayIn()}/stored`, { redirect: "manual" }).catch(
    () => null,
  );
  if (response !== null) {
    setSession(sessionOf(response));
  }
}
