import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/server" with { type: "cf-worker" };

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    // Not earlier: the Worker would have no `Temporal`.
    compatibilityDate: "2026-12-01",
    entrypoint,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/_serverFn/*"] },
    domains: ["uta.tkoyasak.dev"],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, issues: { enabled: true } },
    // `migrate:local` in package.json names the same id.
    env: { DB: bindings.d1({ name: "uta", id: "19671ae6-4563-439b-8466-0a0e3e208c23" }) },
  },
});
