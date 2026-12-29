export const ANSWER_TIMEOUT = 10_000;

export const retryDelay = (failures: number) => Math.min(1000 * 2 ** (failures - 1), 8000);

export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

// Asks until there is an answer, and yields `undefined` after each time that failed.
export async function* asking<T>(
  ask: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
): AsyncGenerator<T | undefined, void> {
  for (let failures = 1; ; failures++) {
    let answer: T;
    try {
      // Not only until the request fails: a connection can die without closing.
      answer = await ask(AbortSignal.any([signal, AbortSignal.timeout(ANSWER_TIMEOUT)]));
    } catch {
      signal.throwIfAborted();
      yield undefined;
      await pause(retryDelay(failures), signal);
      continue;
    }
    yield answer;
    return;
  }
}
