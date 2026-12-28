import type { Options } from "@solidjs/vite-plugin";

// Not in vite.config.ts: the API tests need it without the other plugins of the app.
export const startMode = {
  start: {
    app: "src/web/App.tsx",
    document: "src/web/Document.tsx",
    clientSetup: "./src/web/setup.ts",
  },
  serverFunctions: {
    // Not `/_server`: a tab from before Start mode asks under `/api/`, and must get a 404.
    endpoint: "/api",
    serverSetup: "./src/api/setup.ts",
  },
} satisfies Partial<Options>;
