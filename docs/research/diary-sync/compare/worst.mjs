import { engines, customMerge } from "./methods.mjs";
let uid = 0;
const fresh = () => `文${uid++}を書いた。`;
const time = (f, reps = 7) => {
  const t = [];
  for (let r = 0; r < reps; r++) {
    const s = performance.now();
    f();
    t.push(performance.now() - s);
  }
  t.sort((x, y) => x - y);
  return t[reps >> 1].toFixed(1) + "ms";
};
for (const n of [400, 2000]) {
  const o = Array.from({ length: n }, (_, i) => (i % 2 ? "\n" : fresh()));
  const rw = (x) => x.map((u) => (u === "\n" ? u : fresh()));
  const a = rw(o),
    b = rw(o);
  console.log(
    `${n} units, every other one a newline, both rewrite every sentence:`,
    Object.fromEntries(
      Object.keys(engines).map((e) => [e, time(() => customMerge(engines[e])(o, a, b))]),
    ),
  );
}
