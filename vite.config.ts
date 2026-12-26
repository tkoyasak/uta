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
          // Not a pattern: a place that the pattern below lets through is let through by all of them.
          paths: [
            {
              name: "../../worker/index",
              allowTypeImports: true,
              message: "Import only types from the Worker, or its code ends up in the page.",
            },
          ],
          patterns: [
            {
              group: ["../**", ...outside.map((place) => `!${place}`)],
              message:
                "This folder may not import from there. Compose features in app/, and move what two places need to app/entries/ or lib/.",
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
      "typescript/no-deprecated": "error",
      // It knows React's `className`, not Solid's `class`.
      "react/no-unknown-property": "off",
      // Valibot recommends `v`, and cf/config takes the Worker's entry whole.
      "import/no-namespace": ["error", { ignore: ["valibot", "./worker/index"] }],
    },
    overrides: [
      mayImport(["lib/**"]),
      mayImport(["worker/**"], "../lib/*"),
      mayImport(["app/*"], "../lib/*"),
      // The type of the API comes from the Worker.
      mayImport(["app/entries/**"], "../../lib/*", "../../worker/index"),
      mayImport(["app/session/**"], "../entries/*", "../../lib/*"),
      mayImport(["app/features/**"], "../../entries/*", "../../../lib/*"),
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
