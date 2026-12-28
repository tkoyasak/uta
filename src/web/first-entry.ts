import { fetchEntry } from "../api/functions";

// Not `fetchEntry.url` alone: the release candidate for Solid sends its calls to another address, and
// has no function that gives it.
const args = JSON.stringify([{ method: "GET", data: "DATE" }]);
const url = `${fetchEntry.url.replace("/api/", "/api/data/")}?args=${encodeURIComponent(args)}`;

// Not in the app: its JavaScript has to load first, and the entry can be on its way meanwhile.
export const askForFirstEntry = `{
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
