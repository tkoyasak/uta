import { HydrationScript, useHead } from "@solidjs/web";
import { createRootRoute, Scripts, useTags } from "@tanstack/solid-router";
import type { Element } from "solid-js";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charset: "utf8" },
      // `interactive-widget` keeps the header in sight over the keyboard of iOS. Moving the header by
      // `visualViewport.offsetTop` instead came late, and it shook while scrolling.
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "color-scheme", content: "light dark" },
      { title: "Uta" },
    ],
  }),
  shellComponent: RootDocument,
});

// Not `HeadContent`: it preloads the scripts. WebKit keeps a preload that failed, also over a reload
// (its bug 270357), and the page would then never start again.
function Head() {
  const tags = useTags();
  useHead(() =>
    tags()
      .filter(({ attrs }) => attrs?.["rel"] !== "modulepreload")
      .map(({ tag, attrs, children }) => ({
        tag,
        props: { ...attrs, ...(children !== undefined && { children }) },
      })),
  );
  return <HydrationScript />;
}

function RootDocument(props: { children: Element }) {
  return (
    <html lang="en">
      <head>
        <Head />
      </head>
      <body>
        {props.children}
        <Scripts />
      </body>
    </html>
  );
}
