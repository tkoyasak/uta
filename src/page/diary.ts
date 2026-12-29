import { useMatch, useRouter } from "@tanstack/solid-router";
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onSettled,
} from "solid-js";
import type { Accessor } from "solid-js";
import { dateInTokyo, isDate } from "../diary/date";
import type { EditorHandle } from "../editor/Editor";
import { createLeftovers } from "../writing/leftovers";
import { createWriter } from "../writing/writer";
import type { View, Writer } from "../writing/writer";
import { watchPresence } from "./presence";
import { reloadWhenOutdated } from "./reload";
import { setLeaving } from "./transport";

interface Opened {
  writer: Writer;
  view: Accessor<View>;
}

// The device's clock can end a day, but not name the next one: only the server does.
const isStillToday = (today: string | undefined) => today === dateInTokyo(new Date());

export function createDiary() {
  const router = useRouter();
  const { device } = router.options.context;
  const match = useMatch({ from: "/{-$date}", shouldThrow: false });
  const [conflicts, setConflicts] = createSignal<Array<string>>([]);
  const sendLeftovers = createLeftovers(device, setConflicts);

  // Not read from the match where the writer is made: the match changes when the entry does not.
  const loaded = createMemo(() => {
    const current = match();
    return current?.status === "success" ? current.loaderData : undefined;
  });
  const opened = createMemo((): Opened | undefined => {
    const entry = loaded();
    if (entry === undefined) {
      return undefined;
    }
    const writer = createWriter(entry, device);
    const [view, setView] = createSignal(writer.view());
    writer.subscribe({ changed: (next) => setView(next) });
    onCleanup(() => void writer.close().then(sendLeftovers));
    return { writer, view };
  });
  const today = createMemo((previous: string | undefined) => opened()?.view().today ?? previous);
  const addressed = createMemo(() => {
    const target = match()?.params.date;
    return target !== undefined && isDate(target) ? target : undefined;
  });
  const date = createMemo(() => {
    const known = today();
    return opened()?.view().date ?? addressed() ?? (isStillToday(known) ? known : undefined);
  });

  const otherConflicts = createMemo(() => conflicts().filter((other) => other !== date()));

  createEffect(opened, (now) => {
    if (now !== undefined) {
      sendLeftovers();
    }
  });
  onSettled(() => {
    const stopReloading = reloadWhenOutdated(
      () => device.drafts.outlive() && (opened()?.writer.isKept() ?? true),
    );
    const stopWatching = watchPresence({
      left() {
        setLeaving(true);
        opened()?.writer.leave();
      },
      returned() {
        setLeaving(false);
        const current = opened();
        if (current === undefined) {
          // Not left to the next try, which can be seconds away.
          void router.invalidate();
        } else {
          current.writer.comeBack();
          sendLeftovers();
        }
      },
    });
    return () => {
      stopReloading();
      stopWatching();
    };
  });

  return {
    opened,
    date,
    today,
    conflicts: otherConflicts,
    editor: { current: undefined as EditorHandle | undefined },
    // Says whether another date has to load.
    go(target: string): boolean {
      const known = isStillToday(today()) ? today() : undefined;
      const wanted = target === "today" ? known : target;
      const address = wanted === known ? undefined : wanted;
      if (address !== addressed()) {
        void router.navigate({ to: "/{-$date}", params: { date: address } });
      } else if (wanted !== undefined && wanted === opened()?.view().date) {
        return false;
      } else {
        // Not only `invalidate`: the old day would stay open for typing while the new one loads.
        void router.invalidate({ forcePending: true });
      }
      return true;
    },
  };
}

export const DiaryContext = createContext<ReturnType<typeof createDiary>>();
