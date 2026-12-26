import { createMemo, createSignal, onSettled } from "solid-js";
import { reloadWhenOutdated } from "./reload";
import { startSession } from "./session";
import type { Session, Shown } from "./session";

/** The session as signals. */
export function createView() {
  const [shown, setShown] = createSignal<Shown>();
  const [today, setToday] = createSignal<string>();
  const [conflicts, setConflicts] = createSignal<Array<string>>([]);
  const running: { session?: Session; watch?: ReturnType<typeof reloadWhenOutdated> } = {};

  onSettled(() => {
    running.watch = reloadWhenOutdated(() => running.session?.kept() ?? true);
    running.session = startSession((next) => {
      setShown(next);
      if (next.state.kind !== "loading") {
        setToday(next.state.today);
      }
    }, setConflicts);
  });

  const loaded = createMemo(() => {
    const state = shown()?.state;
    return state === undefined || state.kind === "loading" ? undefined : state;
  });
  const date = createMemo(() => {
    const target = shown()?.target;
    return loaded()?.date ?? (target === "today" ? today() : target);
  });

  return {
    /** The state of the entry once it has loaded. */
    loaded,
    /** The entry itself once it has loaded: a new object for each date that is opened. */
    opened: createMemo(() => (loaded() === undefined ? undefined : shown()?.entry)),
    /** The date in sight, if known. */
    date,
    /** The newest day that the server has named. */
    today,
    loadFailed() {
      const state = shown()?.state;
      return state?.kind === "loading" && state.failed;
    },
    late() {
      const state = loaded();
      return state?.kind === "open" && state.late;
    },
    conflict() {
      const state = loaded();
      return state?.kind === "conflict" ? state : undefined;
    },
    /** Other dates whose draft is a conflict. */
    conflicts: () => conflicts().filter((day) => day !== date()),
    /** Goes to `day`. Whether that opens another entry. */
    go(day: string) {
      const known = today();
      return known !== undefined && (running.session?.go(day, known) ?? false);
    },
    /** The entry and every part have loaded. */
    works: () => running.watch?.works(),
  };
}
