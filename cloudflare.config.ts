import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/server" with { type: "cf-worker" };

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    compatibilityDate: "2026-02-24",
    // For `node:stream`, which TanStack Start imports.
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/_serverFn/*"] },
    domains: ["uta.tkoyasak.dev"],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, issues: { enabled: true } },
    // `migrate:local` in package.json names the same id.
    env: { DB: bindings.d1({ name: "uta", id: "aa1e0cbd-5e4a-40c3-8da3-bb5cc51bb443" }) },
  },
});
