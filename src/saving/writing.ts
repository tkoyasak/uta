import { retryDelay } from "../calls/ask";
import type { Drafts } from "./drafts";
import { areInConflict, includes, meet, NOTHING, union } from "./text";
import type { Text, Version } from "./text";

const TYPING_PAUSE = 1000;
const LATE_AFTER = 30_000;

export interface Device {
  load(date: string): Promise<Text>;
  // Not whether it was saved: as with `load`, the answer is the text that the server has then.
  save(date: string, text: Text, isLeaving: boolean): Promise<Text>;
  drafts: Drafts;
  later(ms: number, run: () => void): () => void;
  now(): number;
  newId(): string;
}

export type Writing = ReturnType<typeof createWriting>;

export function createWriting(date: string, device: Device, changed: () => void) {
  const { drafts } = device;
  const writer = device.newId();
  let changes = 0;
  let own: Text | undefined;
  let onServer: Text | undefined;
  let conflicting: Text | undefined;
  let isConverting = false;
  let hasEnded = false;
  let failures = 0;
  let waitingSince: number | undefined;
  let cancelNext: (() => void) | undefined;

  const isSaved = () =>
    own !== undefined && onServer !== undefined && includes(onServer.version, own.version);

  // Not a text that lacks a change which the server has: the server would not take it.
  const textToSave = () =>
    own !== undefined && !isSaved() && includes(own.version, onServer?.version ?? {})
      ? own
      : undefined;

  function schedule(ms: number) {
    cancelNext?.();
    cancelNext = device.later(ms, () => void sync());
  }

  // Not on the version of the own text, which can be newer than the screen: the user has to have seen
  // every change that a version names.
  function type(body: string, seen: Text) {
    change(body, seen.version);
    schedule(TYPING_PAUSE);
  }

  // Not on the version of the chosen text alone: the rejected one would be in conflict with it again.
  function choose(chosen: Text, rejected: Text) {
    change(chosen.body, union(chosen.version, rejected.version));
    void sync();
  }

  function change(body: string, on: Version) {
    changes++;
    own = { body, version: { ...on, [writer]: changes } };
    drafts.add(date, own);
    conflicting = conflicting && areInConflict(conflicting, own) ? conflicting : undefined;
    changed();
  }

  async function sync(isLeaving = false) {
    if (hasEnded || (isConverting && !isLeaving)) {
      return;
    }
    cancelNext?.();
    if (!isConverting) {
      // Not left to the answer: another tab can have put something newer on the device.
      bringTogether(onServer);
      changed();
    }
    const text = textToSave();
    if (text !== undefined) {
      waitingSince ??= device.now();
    }
    const request = text === undefined ? device.load(date) : device.save(date, text, isLeaving);
    const answer = await request.catch(() => undefined);
    if (hasEnded) {
      return;
    }
    if (answer === undefined) {
      failures++;
      schedule(retryDelay(failures));
      changed();
    } else if (!isConverting) {
      // Not during a conversion: nothing else may change the text then. Its end asks again.
      receive(answer);
    }
  }

  function receive(answer: Text) {
    const [before, base] = [own, onServer];
    // Not each answer: an older one can come late.
    if (onServer === undefined || includes(answer.version, onServer.version)) {
      onServer = answer;
    }
    drafts.removeIncluded(date, onServer.version);
    bringTogether(base);
    failures = 0;
    waitingSince = undefined;
    changed();
    if (isSaved()) {
      cancelNext?.();
    } else if (own !== undefined && own !== before) {
      drafts.add(date, own);
      void sync();
    }
  }

  function bringTogether(base: Text | undefined) {
    // Not the server's first: a draft can have gone on from it, and the user has to see that one.
    const texts = [...drafts.newestFirst(date), ...(onServer === undefined ? [] : [onServer])];
    for (const text of texts) {
      own = own === undefined ? text : meet(own, text, base);
    }
    conflicting = texts.find((text) => own !== undefined && areInConflict(own, text));
  }

  function state() {
    // Not a text of the device before the server has answered or failed: another device can have gone on
    // with it.
    if (own === undefined || (onServer === undefined && failures === 0)) {
      return "loading";
    }
    if (conflicting !== undefined) {
      return "conflict";
    }
    return isSaved() ? "saved" : "unsaved";
  }

  return {
    date,
    view: () => ({
      state: state(),
      own: own ?? NOTHING,
      other: conflicting,
      isLate: waitingSince !== undefined && device.now() - waitingSince >= LATE_AFTER,
      hasFailed: failures > 0,
    }),
    type,
    choose,
    sync,
    setConverting(active: boolean) {
      if (isConverting && !active) {
        schedule(TYPING_PAUSE);
      }
      isConverting = active;
    },
    leave() {
      if (textToSave() !== undefined) {
        void sync(true);
      }
    },
    end() {
      hasEnded = true;
      cancelNext?.();
    },
  };
}
