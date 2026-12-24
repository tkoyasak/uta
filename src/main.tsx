import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import "./styles/global.css";

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

if (import.meta.env.PROD) {
  // After the page's own files, which it would otherwise compete with.
  window.addEventListener("load", () => {
    // Without it the app still works, but only with a connection.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("index.html has no #root");
}
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
