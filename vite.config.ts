import { precompile } from "@ark/aot/unplugin";
import { cloudflare } from "@cloudflare/vite-plugin";
import { devtools } from "@tanstack/devtools-vite";
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import solid from "@solidjs/vite-plugin";
import reylo from "reylo/vite";
import { defineConfig, lazyPlugins } from "vite-plus";
import { serviceWorker } from "./sw/plugin";

// tsrs runs content mappers (reylo's .sql imports) only with this; oxlint gives it no flag.
process.env.TSRS_LINT_RUN_EXTERNAL_CODE = "1";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // @ui-sdk/solid must share the app's copy of the core, or its components throw in dev.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  environments: {
    ssr: {
      // SPA mode sets this only under vite dev, and the prerender's shell header never reaches workerd,
      // so a built Worker would render each date with its loader data instead of one shell.
      define: { "process.env.TSS_SHELL": JSON.stringify("true") },
      optimizeDeps: { include: ["@solidjs/web"] },
    },
  },
  plugins: lazyPlugins(() =>
    // The tests cover pure logic and must not boot the Workers runtime.
    process.env.VITEST
      ? [precompile.vite()]
      : [
          devtools(),
          reylo(),
          cloudflare({ viteEnvironment: { name: "ssr" } }),
          tanstackStart({ spa: { enabled: true } }),
          solid({ ssr: true }),
          precompile.vite({ prune: false }),
          serviceWorker(),
        ],
  ),
  test: { include: ["tests/**/*.test.ts"] },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [
      ...cloudflareLint.ignorePatterns,
      "src/routeTree.gen.ts",
      ".cloudflare/**",
      "packages/tidy-markdown/tidy_markdown*",
    ],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      // Not @tanstack/eslint-plugin-start: its rules need typescript-eslint parser services, which oxlint never passes, and they target React Server Components.
      { name: "@tanstack/router", specifier: "@tanstack/eslint-plugin-router" },
      { name: "uta", specifier: "./lint/layers.ts" },
    ],
    rules: {
      // The shared config assumes React; its rules misread Solid's JSX (class, kebab-case SVG attributes).
      ...Object.fromEntries(
        Object.keys(cloudflareLint.rules ?? {})
          .filter((rule) => rule.startsWith("react/"))
          .map((rule) => [rule, "off"]),
      ),

      "vite-plus/prefer-vite-plus-imports": "error",

      "uta/layers": "error",

      "@tanstack/router/create-route-property-order": "error",
      "@tanstack/router/route-param-names": "error",
    },
    overrides: [
      {
        // TanStack Router redirects by throwing `redirect()`, which is not an Error.
        files: ["src/entities/*/*.functions.ts", "src/routes/*.tsx"],
        rules: { "typescript/only-throw-error": "off" },
      },
      {
        // sw/plugin.ts writes these into the worker at build time.
        files: ["sw/sw.js"],
        globals: { BUILD_ASSETS: "readonly", BUILD_VERSION: "readonly" },
      },
      {
        // Research prototypes are scripts whose output is the result.
        files: ["docs/research/**/*.mjs"],
        rules: { "no-console": "off" },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    ignorePatterns: [
      "src/routeTree.gen.ts",
      "db/migrations/**",
      "packages/tidy-markdown/tidy_markdown*",
    ],
  },
  staged: {
    "*": [
      "vp check --fix",
      () => "betterleaks git --pre-commit --staged --redact --verbose --no-banner",
    ],
    "src/**/*.sql": "reylo analyze",
  },
});
