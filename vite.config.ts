import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import solidLint from "eslint-plugin-solid/configs/v2";
import { defineConfig, lazyPlugins } from "vite-plus";
import { start } from "./start.config";

const GENERATED = [".cloudflare/**", "src/routeTree.gen.ts"];

export default defineConfig(({ command }) => ({
  plugins: lazyPlugins(() => [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      // Not the local diary: the browser tests set their own folder. Not the inspector either: their
      // servers start side by side, and would race for its port.
      ...(process.env.DIARY_STATE
        ? { persistState: { path: process.env.DIARY_STATE }, inspectorPort: false }
        : null),
    }),
    tanstackStart(start),
    solid({ ssr: true }),
  ]),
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
      // Not for the router: a loader throws a redirect to go elsewhere.
      { files: ["src/routes/**"], rules: { "typescript/only-throw-error": "off" } },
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
}));
