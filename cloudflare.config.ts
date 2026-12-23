import { defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index" with { type: "cf-worker" };

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    compatibilityDate: "2026-02-24",
    entrypoint,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    domains: ["uta.tkoyasak.dev"],
    workersDev: false,
    previewUrls: false,
    exports: { Diary: exports.durableObject({ storage: "sqlite" }) },
  },
});
