import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import solidLint from "eslint-plugin-solid/configs/v2";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";

const GENERATED = [".cloudflare/**"];

// Not a new one each time: this file is read more than once for one build.
const buildId = (process.env["UTA_BUILD_ID"] ??= crypto.randomUUID());

const MAY_IMPORT = {
  // Not left out: a new folder could import from anywhere until it is listed.
  "*": [],
  shared: [],
  server: ["shared"],
  calls: ["shared"],
  saving: ["shared", "calls"],
  calendar: ["shared", "calls"],
  conflict: ["calls"],
  search: ["shared", "calls"],
  editor: [],
  page: ["shared", "calls", "saving", "calendar", "conflict", "search", "editor"],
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

export default defineConfig({
  plugins: lazyPlugins(() => [cloudflare(), solid()]),
  define: { BUILD_ID: JSON.stringify(buildId) },
  build: {
    // Not the default, which is older: nothing replaces `Temporal` and `navigation` in a browser without
    // them.
    target: ["chrome144", "edge144", "firefox147", "safari27.3", "ios27.3"],
    // Not left out, although the page is one script: WebKit keeps a preload that failed, also over a
    // reload (its bug 270357), and the page would then never start again.
    modulePreload: false,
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
      "import/no-namespace": [
        "error",
        { ignore: ["valibot", "fast-check", "./src/server/worker"] },
      ],
    },
    overrides: [
      ...folderRules,
      // Not for Playwright: it reads from the pattern which fixtures to start, also if there are none.
      { files: ["tests/browser/**"], rules: { "eslint/no-empty-pattern": "off" } },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: { ignorePatterns: GENERATED },
});
