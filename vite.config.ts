import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";
import { start } from "./start.config";

const GENERATED = [".cloudflare/**", "src/web/routeTree.gen.ts"];

function mayImport(files: Array<string>, ...outside: Array<string>): OxlintOverride {
  return {
    files,
    rules: {
      "typescript/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../**", ...outside.map((place) => `!${place}`)],
              message:
                "This folder may not import from there. Compose features in src/web/, and move what two places need to src/web/entries/ or src/lib/.",
            },
          ],
        },
      ],
    },
  };
}

export default defineConfig({
  plugins: lazyPlugins(() => [
    // Not the local diary: the browser tests set their own folder. Not the inspector either: their
    // servers start side by side, and would race for its port.
    cloudflare(
      process.env.DIARY_STATE
        ? {
            viteEnvironment: { name: "ssr" },
            persistState: { path: process.env.DIARY_STATE },
            inspectorPort: false,
          }
        : { viteEnvironment: { name: "ssr" } },
    ),
    tanstackStart(start),
    solid({ ssr: true }),
  ]),
  environments: {
    ssr: {
      // Set by the build for its own process only, which a Worker does not see. Without it the shell
      // is not a shell but the page of `/`, and any other date fails to hydrate from it.
      define: { "process.env.TSS_PRERENDERING": JSON.stringify("true") },
    },
  },
  build: {
    // WebKit keeps a preload that failed, also over a reload (its bug 270357). The part would then
    // never load again.
    modulePreload: false,
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, ...GENERATED],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-deprecated": "error",
      // Not for Solid: it knows `className`, not `class`.
      "react/no-unknown-property": "off",
      // Valibot recommends `v`, fast-check has no default export, and cf/config takes the
      // Worker's entry whole.
      "import/no-namespace": [
        "error",
        {
          ignore: ["valibot", "fast-check", "./src/web/server", "../api/functions"],
        },
      ],
    },
    overrides: [
      mayImport(["src/lib/**"]),
      mayImport(["src/api/**"], "../lib/*"),
      mayImport(["src/web/*"], "../lib/*", "../api/functions", "../api/setup"),
      mayImport(["src/web/entries/**"], "../../lib/*", "../../api/functions"),
      mayImport(["src/web/session/**"], "../entries/*", "../../lib/*"),
      mayImport(["src/web/features/**"], "../../entries/*", "../../../lib/*"),
    ],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: { ignorePatterns: GENERATED },
  staged: {
    "*": [
      "vp check --fix",
      () => "betterleaks git --pre-commit --staged --redact --verbose --no-banner",
    ],
  },
});
