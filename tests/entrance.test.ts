import { expect, it } from "vite-plus/test";
import config from "../cloudflare.config";

const { worker } = config;

// Cloudflare Access is the only auth (docs/agents/auth.md). A hostname it
// does not cover serves the diary without login.
it("keeps uta.tkoyasak.dev the only way in", () => {
  expect(worker.domains).toEqual(["uta.tkoyasak.dev"]);
  expect("triggers" in worker).toBe(false);
  expect(worker.workersDev).toBe(false);
  expect(worker.previewUrls).toBe(false);
});

it("runs the Worker for the API only", () => {
  expect(worker.assets.runWorkerFirst).toEqual(["/api/*"]);
  expect(worker.assets.notFoundHandling).toBe("single-page-application");
});
