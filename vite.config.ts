import path from "node:path";
import { precompile } from "@ark/aot/unplugin";
import { cloudflare } from "@cloudflare/vite-plugin";
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { Plugin } from "vite-plus";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: lazyPlugins(() =>
    // The tests cover pure logic and must not boot the Workers runtime.
    process.env.VITEST
      ? [precompile.vite()]
      : [
          devtools(),
          tanstackRouter({ target: "react", autoCodeSplitting: true }),
          react(),
          // The Worker test sets its own folder, so that it never touches the local diary.
          cloudflare(
            process.env.DIARY_STATE ? { persistState: { path: process.env.DIARY_STATE } } : {},
          ),
          precompile.vite({ prune: false }),
          serviceWorker(),
        ],
  ),
  environments: {
    // Not pre-bundled like the rest: its bundle has an ArkType of its own, which takes refused input for valid.
    ssr: { optimizeDeps: { exclude: ["@hono/arktype-validator"] } },
  },
  test: {
    // These two start a dev server, so they run only when asked for.
    include: [`tests/**/*.${testKind()}.ts`],
    // Node has no such module, and both the config and the Durable Object import it.
    alias: {
      "cloudflare:workers": path.resolve(import.meta.dirname, "tests/cloudflare-workers.ts"),
    },
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [
      ...cloudflareLint.ignorePatterns,
      "src/routeTree.gen.ts",
      ".cloudflare/**",
      "packages/tidy-markdown/pkg/**",
    ],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      // Not @tanstack/eslint-plugin-start: its rules need typescript-eslint parser services, which oxlint never passes, and they target React Server Components.
      { name: "@tanstack/router", specifier: "@tanstack/eslint-plugin-router" },
      { name: "uta", specifier: "./lint/layers.ts" },
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",

      "uta/layers": "error",
      "@tanstack/router/create-route-property-order": "error",
      "@tanstack/router/route-param-names": "error",
    },
    overrides: [
      {
        // TanStack Router redirects by throwing `redirect()`, which is not an Error.
        files: ["src/routes/**"],
        rules: { "typescript/only-throw-error": "off" },
      },
      {
        // cf/config takes the Worker's entry as a namespace import.
        files: ["cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    ignorePatterns: ["src/routeTree.gen.ts", "packages/tidy-markdown/pkg/**"],
  },
  staged: {
    "*": [
      "vp check --fix",
      () => "betterleaks git --pre-commit --staged --redact --verbose --no-banner",
    ],
  },
});

function testKind(): string {
  if (process.env.TEST_WORKER) {
    return "worker";
  }
  return process.env.TEST_BROWSER ? "browser" : "test";
}

/** Builds `service-worker/sw.ts` and tells it the page and every file of this build. */
function serviceWorker(): Plugin {
  const fileName = "sw.js";
  return {
    name: "uta:service-worker",
    apply: "build",
    enforce: "post",
    applyToEnvironment: ({ name }) => name === "client",
    buildStart() {
      this.emitFile({ type: "chunk", id: "service-worker/sw.ts", fileName });
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const worker = bundle[fileName];
        const page = bundle["index.html"];
        if (worker?.type !== "chunk" || page?.type !== "asset") {
          throw new Error("The build has no service worker or no page");
        }
        const files = Object.keys(bundle)
          .filter((name) => name.startsWith("assets/"))
          .map((name) => `/${name}`);
        const html = page.source.toString();
        worker.code = worker.code
          .replaceAll("__FILES__", JSON.stringify(files))
          .replaceAll("__PAGE__", () => JSON.stringify(html));
      },
    },
  };
}
