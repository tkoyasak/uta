import { retryDelay } from "../../lib/retry";
import { REQUEST_TIMEOUT } from "./deps";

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
    // Not only after a failure: a connection can die without closing.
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
