import { expect, it, vi } from "vite-plus/test";
import config from "../cloudflare.config";

// cf reads the config's `with { type: "cf-worker" }` import as a path and never runs the Worker;
// Vitest ignores the attribute and would run TanStack Start's server entry, which only builds in Vite.
vi.mock(import("../src/server.ts"), () => ({}));

// Cloudflare Access is the only auth (docs/agents/auth.md). A hostname it
// does not cover serves the diary without login.
it("keeps uta.tkoyasak.dev the only Custom Domain and adds no routes", () => {
  expect(config.worker.domains).toEqual(["uta.tkoyasak.dev"]);
  expect(config.worker).not.toHaveProperty("routes");
});
