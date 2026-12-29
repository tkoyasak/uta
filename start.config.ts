import type { tanstackStart } from "@tanstack/solid-start/plugin/vite";

export const start: Parameters<typeof tanstackStart>[0] = {
  // Not `/_shell`, the default: Workers answers a path without a file with index.html.
  spa: { enabled: true, prerender: { outputPath: "/index" } },
  // Not one chunk for each route: the only route is the whole app.
  router: { codeSplittingOptions: { defaultBehavior: [] } },
  // Not `/_serverFn`, the default: a tab from before TanStack Start asks under `/api/`, and has to
  // learn from a 404 that it is outdated.
  serverFns: {
    base: "/api",
    // Not the default, a hash of the file and the name: a tab from before a deploy would lose the
    // functions when a file moves.
    generateFunctionId: ({ functionName }) => functionName.split("_createServerFn_handler")[0],
  },
};
