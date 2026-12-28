import { retryDelay } from "../../lib/retry";
import { REQUEST_TIMEOUT } from "./deps";

/**
 * Asks until there is an answer, and gives it to `answered`. A try fails if `ask` rejects, or if it
 * gets no answer in time, as over a connection that died without closing. `failed` hears of each
 * failure. The returned function ends it: nothing is called after that.
 */
export function keepAsking<T>(
  ask: (signal: AbortSignal) => Promise<T>,
  answered: (answer: T) => void,
  failed: () => void = () => {},
): () => void {
  let failures = 0;
  let current: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function attempt() {
    const request = new AbortController();
    current = request;
    const settle = (then: () => void) => {
      // What comes from a try that was given up is out of date.
      if (current === request) {
        current = undefined;
        clearTimeout(timer);
        then();
      }
    };
    const fail = () =>
      settle(() => {
        request.abort();
        timer = setTimeout(attempt, retryDelay(++failures));
        failed();
      });
    timer = setTimeout(fail, REQUEST_TIMEOUT);
    ask(request.signal).then((answer) => settle(() => answered(answer)), fail);
  }

  attempt();
  return () => {
    clearTimeout(timer);
    current?.abort();
    current = undefined;
  };
}
