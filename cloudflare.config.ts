import { bindings, defineConfig } from "cf/config";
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
    // `migrate:local` in package.json names the same id.
    env: { DB: bindings.d1({ name: "uta", id: "8bb7fec0-d7eb-4f19-8fef-9e1c92c45362" }) },
  },
});
