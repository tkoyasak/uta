import { engines, customMerge } from "./methods.mjs";
let seed = 7;
const rnd = (n) => {
  seed = (seed * 1_103_515_245 + 12_345) & 0x7f_ff_ff_ff;
  return seed % n;
};
let uid = 0;
const fresh = () => `文${uid++}を書いた。`;
const edit = (arr, k) => {
  const a = [...arr];
  for (let i = 0; i < k; i++) {
    const op = rnd(3),
      p = rnd(a.length);
    if (op === 0) {
      a.splice(p, 0, fresh());
    } else if (op === 1) {
      a.splice(p, 1);
    } else {
      a[p] = fresh();
    }
  }
  return a;
};
// 1) Unique sentences (realistic prose): do engines agree?
const names = Object.keys(engines);
const dis = Object.fromEntries(names.map((n) => [n, 0]));
const key = (r) => (r.ask ? "ASK" : r.units.join(""));
for (let i = 0; i < 20_000; i++) {
  const o = Array.from({ length: 12 }, fresh),
    a = edit(o, 1 + rnd(3)),
    b = edit(o, 1 + rnd(3));
  const ref = key(customMerge(engines[names[0]])(o, a, b));
  for (const n of names) {
    if (key(customMerge(engines[n])(o, a, b)) !== ref) {
      dis[n]++;
    }
  }
}
console.log("unique sentences, 20000 merges, results differing from node-diff3:", dis);
// 2) Speed
const time = (f, reps) => {
  const t = [];
  for (let r = 0; r < reps; r++) {
    const s = performance.now();
    f();
    t.push(performance.now() - s);
  }
  t.sort((x, y) => x - y);
  return t[reps >> 1].toFixed(2) + "ms";
};
for (const [label, n, mk] of [
  ["400 sentences, 10 edits each side", 400, (o) => [edit(o, 10), edit(o, 10)]],
  ["400 sentences, both fully rewritten", 400, (o) => [o.map(fresh), o.map(fresh)]],
  ["2000 sentences, both fully rewritten", 2000, (o) => [o.map(fresh), o.map(fresh)]],
]) {
  const o = Array.from({ length: n }, fresh),
    [a, b] = mk(o);
  console.log(
    label,
    Object.fromEntries(names.map((e) => [e, time(() => customMerge(engines[e])(o, a, b), 15)])),
  );
}
