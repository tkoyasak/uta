import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uuu",
    compatibilityDate: "2026-02-24",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/solid-start/server-entry",
    domains: ["uuu.tkoyasak.dev"],
    env: {
      DB: bindings.d1({ name: "uuu-db", id: "3dee64e6-1158-459c-ab9a-c9b899cd8a8d" }),
    },
  },
});
