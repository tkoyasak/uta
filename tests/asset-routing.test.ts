import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vite-plus/test";
import config from "../void.config";

const root = path.resolve(import.meta.dirname, "..");

// A route outside /api, a middleware, a page, an edge rule or void/live makes Void
// send every request through the Worker (`run_worker_first: ["/**"]`,
// packages/void/src/asset-routing.ts), so opening the app would run it.
it("keeps every Void route under routes/api and adds no middleware or pages", () => {
  const routes = readdirSync(path.join(root, "routes"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));
  expect(routes.filter((file) => !file.startsWith(`routes${path.sep}api${path.sep}`))).toEqual([]);
  expect(existsSync(path.join(root, "middleware"))).toBe(false);
  expect(existsSync(path.join(root, "pages"))).toBe(false);
});

it("adds no edge headers, redirects, fallbacks or HTTPS redirect", () => {
  expect("routing" in config).toBe(false);
  expect(existsSync(path.join(root, "public", "_headers"))).toBe(false);
  expect(existsSync(path.join(root, "public", "_redirects"))).toBe(false);
});

it("imports nothing from void/live", () => {
  const sources = ["src", "routes", "db"].flatMap((dir) =>
    readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => path.join(entry.parentPath, entry.name)),
  );
  expect(sources.filter((file) => readFileSync(file, "utf8").includes('"void/live"'))).toEqual([]);
});
