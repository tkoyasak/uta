import { afterEach, expect, it, vi } from "vite-plus/test";
import { send } from "../../src/calls/transport";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("a request fails if no answer comes for too long", async () => {
  const late = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(late.signal);
  vi.stubGlobal(
    "fetch",
    (_: string, { signal }: RequestInit) =>
      new Promise((__, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason));
      }),
  );
  const answer = send("/", { signal: new AbortController().signal });
  late.abort(new Error("Too late"));
  await expect(answer).rejects.toThrow("Too late");
});
