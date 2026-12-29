import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/solid-start";

const noStore = createMiddleware().server(async ({ next }) => {
  const result = await next();
  result.response.headers.set("cache-control", "no-store");
  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [
    noStore,
    createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === "serverFn" }),
  ],
}));
