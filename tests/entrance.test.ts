import { expect, it } from "vite-plus/test";
import config from "../void.config";

// Cloudflare Access is the only auth (docs/agents/auth.md). A hostname it
// does not cover serves the diary without login.
it("keeps uta.tkoyasak.dev the only way in", () => {
  expect(config.cloudflare?.routes).toEqual([{ pattern: "uta.tkoyasak.dev", custom_domain: true }]);
  expect(config.cloudflare?.workers_dev).toBe(false);
  expect(config.cloudflare?.preview_urls).toBe(false);
});
