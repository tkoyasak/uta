import { precompile } from "@ark/aot/unplugin";
import { cloudflare } from "@cloudflare/vite-plugin";
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import stylex from "@stylexjs/unplugin/vite";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import solid from "@solidjs/vite-plugin";
import reylo from "reylo/vite";
import { defineConfig, lazyPlugins } from "vite-plus";

// tsrs runs content mappers (reylo's .sql imports) only with this; oxlint gives it no flag.
process.env.TSRS_LINT_RUN_EXTERNAL_CODE = "1";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // @ui-sdk/solid must share the app's copy of the core, or its components throw in dev.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  environments: {
    ssr: {
      optimizeDeps: { include: ["@solidjs/web"] },
    },
  },
  plugins: lazyPlugins(() =>
    // The tests cover pure logic and must not boot the Workers runtime.
    // oxlint-disable-next-line typescript/no-unsafe-return -- @stylexjs/unplugin types every plugin as any.
    process.env.VITEST
      ? [precompile.vite()]
      : [
          reylo(),
          cloudflare({ viteEnvironment: { name: "ssr" } }),
          tanstackStart(),
          stylex(),
          solid({ ssr: true }),
          precompile.vite({ prune: false }),
        ],
  ),
  test: { include: ["tests/**/*.test.ts"] },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, "src/routeTree.gen.ts", ".cloudflare/**"],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "@stylexjs", specifier: "@stylexjs/eslint-plugin" },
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

      "@stylexjs/valid-styles": "error",
      "@stylexjs/sort-keys": "error",
      "@stylexjs/valid-shorthands": "error",
      "@stylexjs/enforce-extension": "error",
      "@stylexjs/no-unused": "error",
      "@stylexjs/no-legacy-contextual-styles": "error",
      "@stylexjs/no-lookahead-selectors": "error",
      "@stylexjs/no-nonstandard-styles": "error",
      "@stylexjs/no-conflicting-props": "error",
    },
    overrides: [
      {
        // TanStack Router redirects by throwing `redirect()`, which is not an Error.
        files: ["src/entities/*/*.functions.ts", "src/routes/**"],
        rules: { "typescript/only-throw-error": "off" },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    ignorePatterns: ["src/routeTree.gen.ts", "db/migrations/**"],
  },
  staged: {
    "*.{ts,tsx,css,json,yaml,md}": "vp check --fix",
    "src/**/*.sql": "reylo analyze",
    "*": () => "betterleaks git --pre-commit --staged --redact --verbose --no-banner",
  },
});
