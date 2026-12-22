import { defineConfig } from "void/config";

export default defineConfig({
  worker: {
    compatibility_date: "2026-02-24",
    compatibility_flags: ["nodejs_compat"],
  },
  cloudflare: {
    name: "uta",
    account_id: "38035c548aec8b9f948bc536e211c678",
    workers_dev: false,
    preview_urls: false,
    routes: [
      {
        pattern: "uta.tkoyasak.dev",
        custom_domain: true,
      },
    ],
  },
});
