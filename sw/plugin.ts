import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite-plus";

// Emits /sw.js with every file of the client build, so the worker precaches the lazy chunks and the
// wasm too, and a new deploy gets a new cache name that drops the old files.
export function serviceWorker(): Plugin {
  return {
    name: "uta:service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      if (this.environment.name !== "client") {
        return;
      }
      const assets = Object.keys(bundle)
        .filter((file) => !file.startsWith(".vite/") && !file.endsWith(".map"))
        .map((file) => `/${file}`)
        .sort();
      const version = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 16);
      const source = readFileSync(new URL("sw.js", import.meta.url), "utf8")
        .replace("self.__ASSETS__", JSON.stringify(assets))
        .replace("self.__VERSION__", JSON.stringify(version));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}
