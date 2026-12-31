import { lasting } from "../calls/transport";
import { createDrafts } from "./drafts";
import { loadText, saveText } from "./text.functions";
import type { Device } from "./writing";

const newId = () => crypto.randomUUID();

export const createDevice = (): Device => ({
  load: (date) => loadText({ data: { date } }),
  save(date, text, isLeaving) {
    const { signal } = new AbortController();
    if (isLeaving) {
      lasting.add(signal);
    }
    return saveText({ data: { date, text }, signal });
  },
  drafts: createDrafts(() => localStorage, Date.now, newId),
  later(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  now: Date.now,
  newId,
});
