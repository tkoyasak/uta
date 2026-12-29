import { createRouter } from "@tanstack/solid-router";
import { createLoading } from "./page/loading";
import { Waiting } from "./page/Waiting";
import { routeTree } from "./routeTree.gen";
import { createDevice } from "./writing/browser";

export function getRouter() {
  const device = createDevice();
  return createRouter({
    routeTree,
    context: { device, loading: createLoading(device) },
    defaultPendingComponent: Waiting,
  });
}

declare module "@tanstack/solid-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
