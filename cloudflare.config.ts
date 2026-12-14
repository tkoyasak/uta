import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  accountId: "38035c548aec8b9f948bc536e211c678",
  worker: {
    name: "uta",
    compatibilityDate: "2026-02-24",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/solid-start/server-entry",
    domains: ["uta.tkoyasak.dev"],
    env: {
      DB: bindings.d1({ name: "uta", id: "d8dd601e-d8f9-4f64-9c2a-4a5af9f51434" }),
    },
  },
});
