import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import config from "../../cloudflare.config";

it("answers only on the domain that Cloudflare Access protects, and not in a frame", () => {
  expect(config).toMatchObject({
    worker: { domains: ["uta.tkoyasak.dev"], workersDev: false, previewUrls: false },
  });
  expect(readFileSync("public/_headers", "utf8")).toContain("frame-ancestors 'none'");
});
