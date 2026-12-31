import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import solid from "@solidjs/vite-plugin";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import { defineConfig } from "vite-plus";
import { start } from "./start.config";

// Not in vite.config.ts, as Vite+ advises: its Cloudflare plugin does not start under Vitest.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        plugins: [
          tanstackStart(start),
          solid({ ssr: true }),
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              bindings: {
                TEST_MIGRATIONS: await readD1Migrations(
                  path.join(import.meta.dirname, "migrations"),
                ),
              },
            },
          })),
        ],
        define: { BUILD_ID: '"a build"' },
        test: {
          name: "worker",
          include: ["tests/worker/**/*.test.ts"],
          setupFiles: ["tests/worker/migrate.ts"],
          // As a build sets it: the plugin's own way does not reach a Worker under test.
          env: { TSS_SERVER_FN_BASE: "/_serverFn/" },
          // Not kept between runs: TanStack only knows the functions that it has compiled in this one,
          // and would refuse every call.
          fsModuleCache: false,
        },
      },
    ],
  },
});
