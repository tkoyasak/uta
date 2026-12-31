import * as v from "valibot";

// For each writer, the number of its last change that a text takes into account. Not only of the changes
// in its body: one that was given up for this text must not come up again. Not a list of all changes: a
// writer, which is one opening of a date in one tab, only ever goes on from its own last one.
const VersionSchema = v.record(
  v.pipe(v.string(), v.uuid()),
  v.pipe(v.number(), v.integer(), v.minValue(1)),
);
export type Version = Readonly<v.InferOutput<typeof VersionSchema>>;

export const TextSchema = v.object({ body: v.string(), version: VersionSchema });
export type Text = Readonly<v.InferOutput<typeof TextSchema>>;

export const NOTHING: Text = { body: "", version: {} };

export const isBlank = (body: string) => body.trim() === "";

// Not only the same letters: the server stores white space as an empty text.
const isSame = (one: string, other: string) => one === other || (isBlank(one) && isBlank(other));

export const includes = (one: Version, other: Version) =>
  Object.entries(other).every(([writer, change]) => (one[writer] ?? 0) >= change);

export const areInConflict = (one: Text, other: Text) =>
  !includes(one.version, other.version) && !includes(other.version, one.version);

const combine = (one: Version, other: Version, pick: (...numbers: Array<number>) => number) =>
  Object.fromEntries(
    Object.keys({ ...one, ...other }).map((id) => [id, pick(one[id] ?? 0, other[id] ?? 0)]),
  );

export const union = (one: Version, other: Version): Version => combine(one, other, Math.max);

// The body that needs no choice: both have it, or only one of them changed `base`, on which both were
// written.
function agreedBody(own: Text, other: Text, base: Text | undefined): string | undefined {
  if (isSame(own.body, other.body)) {
    return own.body;
  }
  // Not an older base: a text that took back something which both know would then count as unchanged.
  const common = combine(own.version, other.version, Math.min);
  if (!base || !includes(base.version, common) || !includes(common, base.version)) {
    return undefined;
  }
  if (isSame(other.body, base.body)) {
    return own.body;
  }
  return isSame(own.body, base.body) ? other.body : undefined;
}

// The text to go on with when another one turns up. In a conflict it stays the own one.
export function meet(own: Text, other: Text, base: Text | undefined): Text {
  if (includes(own.version, other.version)) {
    return own;
  }
  if (includes(other.version, own.version)) {
    return other;
  }
  const body = agreedBody(own, other, base);
  return body === undefined ? own : { body, version: union(own.version, other.version) };
}
