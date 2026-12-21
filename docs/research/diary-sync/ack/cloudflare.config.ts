import { defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "diary-sync-ack",
    compatibilityDate: "2026-02-24",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/worker.js",
    exports: {
      default: exports.worker({}),
      Doc: exports.durableObject({ storage: "sqlite" }),
      HibDoc: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
