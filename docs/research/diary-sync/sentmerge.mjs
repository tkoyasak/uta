import { diffIndices } from "node-diff3";
export const sentences = (s) => s.match(/[^。！？\n]*(?:[。！？]+|\n|$)/g).filter(Boolean);
const hunks = (o, x) =>
  diffIndices(o, x).map((h) => ({
    s: h.buffer1[0],
    e: h.buffer1[0] + h.buffer1[1],
    ins: h.buffer2Content,
  }));
const same = (h, k) => h.s === k.s && h.e === k.e && h.ins.join("") === k.ins.join("");
// Two hunks clash when they change the same base sentence, or insert at one point with different text.
const clash = (h, k) => {
  if (same(h, k)) {
    return false;
  }
  if (h.s === h.e && k.s === k.e) {
    return h.s === k.s;
  }
  if (h.s === h.e) {
    return k.s < h.s && h.s < k.e;
  }
  if (k.s === k.e) {
    return h.s < k.s && k.s < h.e;
  }
  return h.s < k.e && k.s < h.e;
};
export function merge(base, ours, theirs) {
  const o = sentences(base),
    A = hunks(o, sentences(ours)),
    B = hunks(o, sentences(theirs));
  if (A.some((h) => B.some((k) => clash(h, k)))) {
    return { ask: true };
  }
  const all = [...A, ...B.filter((k) => !A.some((h) => same(h, k)))].sort(
    (h, k) => h.s - k.s || h.e - h.s - (k.e - k.s),
  ); // at one point, an insertion goes before a change
  const out = [];
  let at = 0;
  for (const h of all) {
    out.push(...o.slice(at, h.s), ...h.ins);
    at = Math.max(at, h.e);
  }
  out.push(...o.slice(at));
  return { ask: false, text: out.join("") };
}
