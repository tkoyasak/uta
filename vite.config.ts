import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";

const GENERATED = [".cloudflare/**", "packages/tidy-markdown/pkg/**"];

/** Allows `files` to leave their folder only for the places that `outside` names. */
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
                "This folder may not import from there. Compose features in src/, and move what two places need to src/entries/ or shared/.",
            },
            {
              group: ["**/worker/**"],
              allowTypeImports: true,
              message: "Import only types from the Worker, or its code ends up in the page.",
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
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, ...GENERATED],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      // It knows React's `className`, not Solid's `class`.
      "react/no-unknown-property": "off",
    },
    overrides: [
      mayImport(["shared/**"]),
      mayImport(["worker/**"], "../shared/*"),
      mayImport(["src/*"], "../shared/*"),
      // The type of the API comes from the Worker.
      mayImport(["src/entries/**"], "../../shared/*", "../../worker/index"),
      mayImport(["src/features/**"], "../../entries/*", "../../../shared/*"),
      {
        // cf/config takes the Worker's entry as a namespace import.
        files: ["cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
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
