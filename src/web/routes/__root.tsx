import { createRootRoute, Outlet, Scripts, useTags } from "@tanstack/solid-router";
import { HydrationScript, useHead } from "@solidjs/web";
import type { Element } from "solid-js";
import { askForFirstEntry } from "../first-entry";
import "../global.css";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charset: "utf8" },
      // `interactive-widget` keeps the header in sight over the keyboard of iOS. Moving the header
      // by `visualViewport.offsetTop` instead came late, and it shook while scrolling.
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "color-scheme", content: "light dark" },
      { title: "Uta" },
    ],
    scripts: [{ children: askForFirstEntry }],
  }),
  shellComponent: Shell,
  component: Outlet,
});

// Not `HeadContent`: it preloads the scripts. WebKit keeps a preload that failed, also over a reload
// (its bug 270357), and the page would then never start again.
function Head() {
  const tags = useTags();
  useHead(() =>
    tags().map(({ tag, attrs, children }) => {
      if (attrs?.["rel"] === "modulepreload") {
        // Not left out: the page would ask for them one after the other.
        return { tag: "script", props: { type: "module", src: String(attrs["href"]) } };
      }
      return children === undefined
        ? { tag, props: { ...attrs } }
        : { tag, props: { ...attrs, children }, key: "first-entry" };
    }),
  );
  return <HydrationScript />;
}

function Shell(props: { children: Element }) {
  return (
    <html lang="ja">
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
