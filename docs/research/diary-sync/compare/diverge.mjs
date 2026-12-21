import { engines, dmpSanitySafe } from "./methods.mjs";
const pool = [
  "朝は晴れ。",
  "昼は曇り。",
  "夜は雨。",
  "風が強い。",
  "猫が鳴く。",
  "本を読む。",
  "茶を飲む。",
];
let seed = 42;
const rnd = (n) => {
  seed = (seed * 1_103_515_245 + 12_345) & 0x7f_ff_ff_ff;
  return seed % n;
};
const edit = (arr, k = 1 + rnd(3)) => {
  const a = [...arr];
  for (let i = 0; i < k; i++) {
    const op = rnd(3),
      p = rnd(a.length + 1);
    if (op === 0) {
      a.splice(p, 0, pool[rnd(pool.length)]);
    } else if (op === 1 && a.length) {
      a.splice(Math.min(p, a.length - 1), 1);
    } else if (a.length) {
      a[Math.min(p, a.length - 1)] = pool[rnd(pool.length)];
    }
  }
  return a;
};
const cost = (hs) => hs.reduce((n, h) => n + (h.e - h.s) + h.ins.length, 0);
const names = Object.keys(engines);
const stats = Object.fromEntries(
  names.map((n) => [n, { worse: 0, better: 0, hunksMore: 0, hunksFewer: 0 }]),
);
let shown = 0,
  throws = 0;
for (let i = 0; i < 100_000; i++) {
  const o = Array.from({ length: 6 }, () => pool[rnd(pool.length)]),
    a = edit(o);
  const ref = engines[names[0]](o, a);
  for (const n of names.slice(1)) {
    const h = engines[n](o, a);
    const d = cost(h) - cost(ref);
    if (d > 0) {
      stats[n].worse++;
    }
    if (d < 0) {
      stats[n].better++;
    }
    if (h.length > ref.length) {
      stats[n].hunksMore++;
    }
    if (h.length < ref.length) {
      stats[n].hunksFewer++;
    }
    if (n === "fast-myers-diff" && d === 0 && h.length !== ref.length && shown < 2) {
      shown++;
      console.log({
        o: o.join(""),
        a: a.join(""),
        nd3: ref.map((x) => [x.s, x.e, x.ins.join("")]),
        fmd: h.map((x) => [x.s, x.e, x.ins.join("")]),
      });
    }
  }
  if (i < 20_000) {
    const b = edit(o);
    if (dmpSanitySafe(o, a, b).threw) {
      throws++;
    }
  }
}
console.log("vs node-diff3 diffIndices, per single diff (100k):", stats);
console.log("@sanity/diff-match-patch throws:", throws, "/ 20000");
