import { createRouter } from "@tanstack/solid-router";
import { Waiting } from "./page/Waiting";
import { routeTree } from "./routeTree.gen";

export const getRouter = () =>
  createRouter({
    routeTree,
    defaultPendingComponent: Waiting,
    // Not the default: the app would then start half a second late.
    defaultPendingMinMs: 0,
  });

declare module "@tanstack/solid-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
