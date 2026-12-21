import { bindings, defineConfig, exports } from "cf/config";
// oxlint-disable-next-line import/no-namespace -- cf infers the Worker's exports, and so ctx.exports, from the module namespace.
import * as entrypoint from "./src/server.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    compatibilityDate: "2026-02-24",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    domains: ["uta.tkoyasak.dev"],
    exports: {
      default: exports.worker({}),
      EntryDocument: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      DB: bindings.d1({ name: "uta", id: "d8dd601e-d8f9-4f64-9c2a-4a5af9f51434" }),
    },
  },
});
