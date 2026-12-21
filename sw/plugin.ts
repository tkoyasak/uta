import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite-plus";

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
        .replace("BUILD_ASSETS", JSON.stringify(assets))
        .replace("BUILD_VERSION", JSON.stringify(version));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}
