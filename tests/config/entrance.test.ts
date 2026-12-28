import { readFileSync } from "node:fs";
import { expect, it, vi } from "vite-plus/test";
import config from "../../cloudflare.config";

// Not the Worker itself: a part of it exists only in a build.
vi.mock("../../src/api/worker", () => ({}));

it("answers only on the domain that Cloudflare Access protects, and not in a frame", () => {
  expect(config).toMatchObject({
    worker: { domains: ["uta.tkoyasak.dev"], workersDev: false, previewUrls: false },
  });
  expect(readFileSync("public/_headers", "utf8")).toContain("frame-ancestors 'none'");
});
