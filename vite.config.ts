import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";

const GENERATED = [".cloudflare/**"];

/** Allows `files` to leave their folder only for the places that `outside` names. */
function mayImport(files: Array<string>, ...outside: Array<string>): OxlintOverride {
  return {
    files,
    rules: {
      "typescript/no-restricted-imports": [
        "error",
        {
          // Not a pattern: a place that the pattern below lets through is let through by all of them.
          paths: [
            {
              name: "../../api/index",
              allowTypeImports: true,
              message: "Import only types from the Worker, or its code ends up in the page.",
            },
          ],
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
    solid(),
    // The browser tests set their own folder, so that they never touch the local diary. Their
    // servers start side by side, and would race for the inspector's port.
    cloudflare(
      process.env.DIARY_STATE
        ? { persistState: { path: process.env.DIARY_STATE }, inspectorPort: false }
        : {},
    ),
  ]),
  build: {
    // WebKit keeps a preload that failed, also over a reload (its bug 270357). The part would then
    // never load again.
    modulePreload: false,
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, ...GENERATED],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      // The conventions of docs/agents/api.md.
      { name: "uta", specifier: "./lint/uta.ts" },
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-deprecated": "error",
      // It knows React's `className`, not Solid's `class`.
      "react/no-unknown-property": "off",
      // Valibot recommends `v`, fast-check has no default export, and cf/config takes the
      // Worker's entry whole.
      "import/no-namespace": ["error", { ignore: ["valibot", "fast-check", "./src/api/index"] }],
    },
    overrides: [
      mayImport(["src/lib/**"]),
      mayImport(["src/api/**"], "../lib/*"),
      mayImport(["src/web/*"], "../lib/*"),
      // The type of the API comes from the Worker.
      mayImport(["src/web/entries/**"], "../../lib/*", "../../api/index"),
      mayImport(["src/web/session/**"], "../entries/*", "../../lib/*"),
      mayImport(["src/web/features/**"], "../../entries/*", "../../../lib/*"),
      // The API reads the time only from `now`, also through the helpers that it calls.
      { files: ["src/api/**", "src/lib/**"], rules: { "uta/no-clock": "error" } },
      { files: ["src/api/**"], rules: { "uta/status-in-response": "error" } },
      // It gives the API its clock.
      { files: ["src/api/index.ts"], rules: { "uta/no-clock": "off" } },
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
