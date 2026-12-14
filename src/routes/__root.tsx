import type { JSX } from "@solidjs/web";
import { HeadContent, Scripts, createRootRoute } from "@tanstack/solid-router";
import { attrs, create } from "@stylexjs/stylex";
import { DevStyleXInject } from "../components/DevStyleXInject";
import appCss from "../styles/global.css?url";
import { colors } from "../styles/tokens.stylex";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#24222b" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "uta" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "Uta" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/app/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/app/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootDocument,
});

function RootDocument(props: { children: JSX.Element }) {
  return (
    <html lang="ja" {...attrs(styles.html)}>
      <head>
        {/* In the shell, not head(): the client ignores a charset meta. */}
        <meta charset="utf-8" />
        <HeadContent />
        <DevStyleXInject />
      </head>
      <body>
        {props.children}
        <Scripts />
      </body>
    </html>
  );
}

const styles = create({
  html: {
    backgroundColor: colors.bg,
    color: colors.fg,
  },
});
