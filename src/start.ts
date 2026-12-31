import { createCsrfMiddleware, createStart } from "@tanstack/solid-start";

// Not left out: a request from another website for a function that only reads would then be answered.
export const startInstance = createStart(() => ({
  requestMiddleware: [
    createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === "serverFn" }),
  ],
}));
