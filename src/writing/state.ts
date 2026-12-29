import type { LoadedEntry, Refusal, Revision, SaveInput } from "../diary/types";

export type Save = Omit<SaveInput, "date">;

// Text that the server has not confirmed, as the device keeps it.
export interface Draft {
  body: string;
  replaces: Array<string>;
  // The version under which exactly this body was sent.
  sent?: string | undefined;
}

interface Text {
  text: string;
  // The body that the text was written on. Unknown for a draft of an earlier page.
  base: string | undefined;
  // Every version that the text builds on, newest last.
  replaces: Array<string>;
}

export type Writing =
  | (Text & { kind: "saved" })
  | (Text & { kind: "unsaved" })
  | (Text & { kind: "saving"; save: Save })
  | (Text & { kind: "conflict"; theirs: { body: string; version: string } });

const asStored = (body: string) => (body.trim() === "" ? "" : body);

export const isSameBody = (one: string, other: string) => asStored(one) === asStored(other);

const holding = ({ body, version }: Revision): Writing => ({
  kind: "saved",
  text: body,
  base: body,
  replaces: version === null ? [] : [version],
});

export const lastVersionOf = ({ replaces }: Pick<Draft, "replaces">) => replaces.at(-1) ?? null;

export function open(entry: LoadedEntry, draft: Draft | undefined): Writing {
  // Not by the body alone: under another version it can be an older save of the same text, with one
  // in between that the draft takes back.
  if (
    draft === undefined ||
    (lastVersionOf(draft) === entry.version && isSameBody(entry.body, draft.body))
  ) {
    return holding(entry);
  }
  const { body, replaces, sent } = draft;
  const text = { text: body, base: undefined, replaces };
  return sent === undefined
    ? { kind: "unsaved", ...text }
    : { kind: "saving", ...text, save: { body, version: sent, replaces } };
}

export function type(state: Writing, text: string): Writing {
  if (state.kind === "saving" || state.kind === "conflict") {
    return { ...state, text };
  }
  return { ...state, kind: text === state.base ? "saved" : "unsaved", text };
}

export function send(state: Writing, newVersion: () => string): Extract<Writing, { save: Save }> {
  // Under its first version: a second one would conflict with the first if only the reply was lost.
  if (state.kind === "saving" && state.save.body === state.text) {
    return state;
  }
  const { text, base, replaces } = state;
  const version = newVersion();
  return {
    kind: "saving",
    text,
    base,
    replaces: [...replaces, version],
    save: { body: text, version, replaces },
  };
}

export function answer(state: Writing, save: Save, refusal: Refusal | undefined): Writing {
  // Not for an older save: it is refused because a newer one arrived first.
  if (state.kind !== "saving" || state.save.version !== save.version) {
    return state;
  }
  const { text, base, replaces } = state;
  if (refusal === undefined || isSameBody(refusal.body, save.body)) {
    const version = refusal?.version ?? save.version;
    return type({ kind: "saved", text, base: save.body, replaces: [version] }, text);
  }
  if (isSameBody(refusal.body, text)) {
    return { kind: "saved", text, base: text, replaces: [refusal.version] };
  }
  if (refusal.builtUpon && text === save.body) {
    return holding(refusal);
  }
  // Not a conflict: it is the body that this text was written on, under a new version.
  if (base !== undefined && isSameBody(refusal.body, base)) {
    return { kind: "unsaved", text, base, replaces: [...replaces, refusal.version] };
  }
  return { kind: "conflict", text, base, replaces, theirs: refusal };
}

export function refresh(state: Writing, revision: Revision): Writing {
  // Not by body: the server stores a blank one as empty, and the editor keeps what was typed.
  const isNews = revision.version !== lastVersionOf(state);
  return state.kind === "saved" && isNews ? holding(revision) : state;
}

export function keepOwn(state: Writing): Writing {
  if (state.kind !== "conflict") {
    return state;
  }
  const { text, theirs, replaces } = state;
  const next = { text, base: theirs.body, replaces: [...replaces, theirs.version] };
  return type({ kind: "saved", ...next }, text);
}

export const takeTheirs = (state: Writing): Writing =>
  state.kind === "conflict" ? holding(state.theirs) : state;

export function draftOf(state: Writing): Draft | undefined {
  if (state.kind === "saved") {
    return undefined;
  }
  const { text, replaces } = state;
  const isSent = state.kind === "saving" && state.save.body === text;
  return { body: text, replaces, sent: isSent ? state.save.version : undefined };
}
