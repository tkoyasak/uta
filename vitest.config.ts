import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite-plus";
import { startMode } from "./start-mode.config";

// Not in vite.config.ts: the plugins of the app must not load for the tests.
export default defineConfig({
  test: {
    projects: [
      {
        test: { name: "unit", include: ["tests/{config,entries,features,lib,lint}/**/*.test.ts"] },
      },
      {
        plugins: [
          solid(startMode),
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
        test: {
          name: "worker",
          include: ["tests/worker/**/*.test.ts"],
          setupFiles: ["tests/support/migrate.ts"],
        },
      },
      {
        // Needs a build first, so `vpr test` leaves it out.
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.ts"],
          // Saving alone takes a second of quiet, and a retry backs off.
          expect: { poll: { timeout: 10_000 } },
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
