import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import solidLint from "eslint-plugin-solid/configs/v2";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";
import { start } from "./start.config";

const GENERATED = [".cloudflare/**", "src/routeTree.gen.ts"];

// Not a new one each time: this file is read more than once for one build.
const buildId = (process.env["UTA_BUILD_ID"] ??= crypto.randomUUID());

const MAY_IMPORT = {
  // Not left out: a new folder could import from anywhere until it is listed.
  "*": [],
  shared: [],
  server: ["shared"],
  calls: ["server"],
  saving: ["shared", "calls"],
  diary: ["shared"],
  writing: ["shared", "diary", "calls"],
  calendar: ["shared", "calls"],
  conflict: ["calls"],
  search: ["shared", "calls"],
  editor: [],
  page: ["shared", "calls", "saving", "calendar", "conflict", "search", "editor"],
  routes: ["shared", "page"],
};

const folderRules = Object.entries(MAY_IMPORT).map(([folder, others]): OxlintOverride => ({
  files: [`src/${folder}/**`],
  rules: {
    "typescript/no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["../**", ...others.map((other) => `!../${other}/*`)],
            message: "MAY_IMPORT in vite.config.ts does not let this folder import from there.",
          },
        ],
      },
    ],
  },
}));

export default defineConfig(({ command }) => ({
  plugins: lazyPlugins(() => [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(start),
    solid({ ssr: true }),
  ]),
  define: { BUILD_ID: JSON.stringify(buildId) },
  // Not the default, which is older: nothing replaces `Temporal` in a browser without it.
  build: { target: ["chrome144", "edge144", "firefox139", "safari27.3", "ios27.3"] },
  environments: {
    ssr: {
      // Not left to TanStack: it sets this for its own process, and the Worker that draws the shell
      // does not see it. The shell would then hold the diary's entry of the day it was built.
      define: command === "build" ? { "process.env.TSS_PRERENDERING": '"true"' } : {},
    },
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, ...GENERATED],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "solid", specifier: "eslint-plugin-solid" },
    ],
    rules: {
      ...solidLint.rules,
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-deprecated": "error",
      // Not for Solid: they know `className`, not `class`, and expect components that run again.
      "react/immutability": "off",
      "react/no-unknown-property": "off",
      "react/refs": "off",
      "react-hooks/rules-of-hooks": "off",
      "import/no-namespace": ["error", { ignore: ["valibot", "fast-check", "./src/server"] }],
    },
    overrides: [
      ...folderRules,
      // Not for the router: a loader throws a redirect to go elsewhere.
      { files: ["src/routes/**"], rules: { "typescript/only-throw-error": "off" } },
      // Not for Playwright: it reads from the pattern which fixtures to start, also if there are none.
      { files: ["tests/browser/**"], rules: { "eslint/no-empty-pattern": "off" } },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: { ignorePatterns: GENERATED },
}));
