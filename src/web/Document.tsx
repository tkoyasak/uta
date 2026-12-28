import type { ParentProps } from "solid-js";
import { serverFunctionUrl } from "@solidjs/web/server-functions";
import { fetchEntry } from "../api/functions";

// Not in the app: its JavaScript has to load first, and the entry can be on its way meanwhile.
const askForFirstEntry = (url: string) => `{
  const date = location.pathname.slice(1) || "today";
  let drafts = false;
  try {
    drafts = Object.keys(localStorage).some((key) => key.startsWith("uta:draft:"));
  } catch {}
  // Not asked with a draft around: another tab may save it while the answer is on the way, and the
  // page could no longer tell that the answer is older than the text.
  if (!drafts && /^(today|\\d{4}-\\d{2}-\\d{2})$/.test(date)) {
    const answer = fetch(${JSON.stringify(url)}.replace("DATE", date)).then((response) =>
      response.ok ? response : Promise.reject(new Error("Not loaded")),
    );
    answer.catch(() => {});
    window.firstEntry = { date, answer };
  }
}`;

export default function Document(props: ParentProps) {
  return (
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        {/* `interactive-widget` keeps the header in sight over the keyboard of iOS. Moving the
        header by `visualViewport.offsetTop` instead came late, and it shook while scrolling. */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="color-scheme" content="light dark" />
        <title>Uta</title>
        <script innerHTML={askForFirstEntry(serverFunctionUrl(fetchEntry, "DATE"))} />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
