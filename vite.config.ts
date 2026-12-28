import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { OxlintOverride } from "vite-plus/lint";
import { startMode } from "./start-mode.config";

const GENERATED = [".cloudflare/**"];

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
    solid(startMode),
    // Not the local diary: the browser tests set their own folder. Not the inspector either: their
    // servers start side by side, and would race for its port.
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
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-deprecated": "error",
      // Not for Solid: it knows `className`, not `class`.
      "react/no-unknown-property": "off",
      // Valibot recommends `v`, fast-check has no default export, and cf/config takes the
      // Worker's entry whole.
      "import/no-namespace": ["error", { ignore: ["valibot", "fast-check", "./src/api/worker"] }],
    },
    overrides: [
      mayImport(["src/lib/**"]),
      mayImport(["src/api/**"], "../lib/*"),
      mayImport(["src/web/*"], "../lib/*", "../api/functions"),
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
