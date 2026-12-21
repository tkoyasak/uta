import type { JSX } from "@solidjs/web";
import { TanStackDevtools } from "@tanstack/solid-devtools";
import { hotkeysDevtoolsPlugin } from "@tanstack/solid-hotkeys-devtools";
import { HeadContent, Scripts, createRootRoute } from "@tanstack/solid-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/solid-router-devtools";
import { onSettled } from "solid-js";
import appCss from "../styles/global.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#24222b" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Uta" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "Uta" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/app/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootDocument,
});

function RootDocument(props: { children: JSX.Element }) {
  // Under vite dev the worker would serve stale modules over hot reloads.
  onSettled(() => {
    if (import.meta.env.PROD) {
      void navigator.serviceWorker.register("/sw.js");
    }
  });
  return (
    <html lang="ja">
      <head>
        {/* In the shell, not head(): the client ignores a charset meta. */}
        <meta charset="utf-8" />
        <HeadContent />
      </head>
      <body>
        {props.children}
        {/* A function, not an element: an element is created while hydrating and misses its key. */}
        <TanStackDevtools
          plugins={[
            { name: "TanStack Router", render: () => <TanStackRouterDevtoolsPanel /> },
            hotkeysDevtoolsPlugin(),
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
}
