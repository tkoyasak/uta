import { expect, it } from "vite-plus/test";
import config from "../cloudflare.config";

// Cloudflare Access is the only auth (docs/agents/auth.md). A hostname it
// does not cover serves the diary without login.
it("keeps uta.tkoyasak.dev the only Custom Domain and adds no routes", () => {
  expect(config.worker.domains).toEqual(["uta.tkoyasak.dev"]);
  expect(config.worker).not.toHaveProperty("routes");
});
