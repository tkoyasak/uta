import { afterEach, expect, it, vi } from "vite-plus/test";
import { call } from "../../src/calls/transport";
import { TextSchema } from "../../src/shared/text";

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
  const answer = call("loadText", {}, TextSchema);
  late.abort(new Error("Too late"));
  await expect(answer).rejects.toThrow("Too late");
});
