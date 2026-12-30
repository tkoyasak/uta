import { loadText, saveText } from "../calls/functions";
import { createDrafts } from "./drafts";
import type { Device } from "./writing";

const newId = () => crypto.randomUUID();

export const createDevice = (): Device => ({
  load: (date) => loadText({ date }),
  save: (date, text, isLeaving) => saveText({ date, text }, { isLeaving }),
  drafts: createDrafts(() => localStorage, Date.now, newId),
  later(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  now: Date.now,
  newId,
});
