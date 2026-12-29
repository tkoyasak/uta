// Not each event: a tab that is shown fires several.
const SAME_RETURN = 1000;

export function watchPresence(page: { left(): void; returned(): void }): () => void {
  const watching = new AbortController();
  const { signal } = watching;
  let returnedAt = Date.now();

  const away = () => {
    returnedAt = 0;
  };
  const leave = () => {
    away();
    page.left();
  };
  const comeBack = () => {
    if (Date.now() - returnedAt > SAME_RETURN) {
      returnedAt = Date.now();
      page.returned();
    }
  };

  addEventListener("pagehide", leave, { signal });
  addEventListener("pageshow", ({ persisted }) => persisted && comeBack(), { signal });
  // Not only `visibilitychange`: a window next to another one is left without being hidden.
  addEventListener("blur", away, { signal });
  addEventListener("focus", comeBack, { signal });
  addEventListener("online", () => page.returned(), { signal });
  document.addEventListener(
    "visibilitychange",
    () => (document.visibilityState === "visible" ? comeBack() : leave()),
    { signal },
  );
  return () => watching.abort();
}
