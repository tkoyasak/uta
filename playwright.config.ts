import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  // Saving alone takes a second of quiet, and a retry backs off.
  expect: { timeout: 10_000 },
  use: {
    channel: "chrome",
    viewport: { width: 1200, height: 800 },
    trace: "retain-on-failure",
  },
});
