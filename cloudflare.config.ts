import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/server/worker" with { type: "cf-worker" };

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    // Not earlier: the Worker would have no `Temporal`.
    compatibilityDate: "2026-12-01",
    entrypoint,
    assets: {
      notFoundHandling: "single-page-application",
      // Not only `/api/`: a tab from before it has to get a 404 to notice that it is outdated.
      runWorkerFirst: ["/api/*", "/_serverFn/*"],
    },
    domains: ["uta.tkoyasak.dev"],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, issues: { enabled: true } },
    // `migrate:local` in package.json names the same id.
    env: { DB: bindings.d1({ name: "uta", id: "aa1e0cbd-5e4a-40c3-8da3-bb5cc51bb443" }) },
  },
});
