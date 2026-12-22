import { precompile } from "@ark/aot/unplugin";
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import solid from "@solidjs/vite-plugin";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { voidPlugin } from "void";
import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // @ui-sdk/solid must share the app's copy of the core, or its components throw in dev.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  plugins: lazyPlugins(() =>
    // The tests cover pure logic and must not boot the Workers runtime.
    process.env.VITEST
      ? [precompile.vite()]
      : [
          devtools(),
          tanstackRouter({ target: "solid", autoCodeSplitting: true }),
          voidPlugin(),
          solid(),
          precompile.vite({ prune: false }),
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
      ".void/**",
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
      // Void's client build swaps void/db for an empty stub and bundles *.server.ts without an error, so a page
      // that reaches D1 fails only at runtime. TanStack Start's import protection refused it at build time.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/*.server", "void/db"],
              message: "Only routes/api/ reaches D1. Call the API through void/client instead.",
            },
          ],
        },
      ],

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
        files: ["routes/api/**", "**/*.server.ts"],
        rules: { "no-restricted-imports": "off" },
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
      ".void/**",
      "packages/tidy-markdown/tidy_markdown*",
    ],
  },
  staged: {
    "*": [
      "vp check --fix",
      () => "betterleaks git --pre-commit --staged --redact --verbose --no-banner",
    ],
  },
});
