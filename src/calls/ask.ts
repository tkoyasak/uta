export { ANSWER_TIMEOUT } from "./transport";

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
  ask: () => Promise<T>,
  signal: AbortSignal,
): AsyncGenerator<T | undefined, void> {
  for (let failures = 1; ; failures++) {
    let answer: T;
    try {
      answer = await ask();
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
