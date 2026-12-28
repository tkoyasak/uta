import type { tanstackStart } from "@tanstack/solid-start/plugin/vite";

// Not in vite.config.ts: the API tests need it without the other plugins of the app.
export const start: Parameters<typeof tanstackStart>[0] = {
  srcDirectory: "src/web",
  // Not `/_shell`: Workers answers an unknown path with index.html.
  spa: { enabled: true, prerender: { outputPath: "/index.html" } },
  // Not a file for each route: the only route is the whole app, and it would load after the first.
  router: { codeSplittingOptions: { defaultBehavior: [] } },
  serverFns: {
    // Not `/_serverFn`: a tab from before TanStack Start asks under `/api/`, and must get a 404.
    base: "/api",
    // Not the hash that is there by default: it changes when the file moves, and with it the address
    // that a tab from before a deploy calls.
    generateFunctionId({ functionName }) {
      const [name, rest] = functionName.split("_createServerFn_handler");
      if (rest !== "") {
        throw new Error(`${functionName} is not named as expected, and its address would change`);
      }
      return name;
    },
  },
};
