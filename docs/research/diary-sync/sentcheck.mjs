import { merge } from "./sentmerge.mjs";
const cases = [
  [
    "same word: time",
    "ASK",
    "会議は10:30から。夜は雨。",
    "会議は11:30から。夜は雨。",
    "会議は10:45から。夜は雨。",
  ],
  ["same word: date", "ASK", "12月3日に出発。", "12月5日に出発。", "11月3日に出発。"],
  [
    "insert before a sentence the other rewrote",
    "MERGE",
    "X。まずいした今日は。",
    "X。まずい。まずいした今日は。",
    "X。おいしいご飯晴れ。",
  ],
  [
    "adjacent sentences, same paragraph",
    "MERGE",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は快晴。昼は曇り。夜は雨。",
    "朝は晴れ。昼は薄曇り。夜は雨。",
  ],
  [
    "distant sentences",
    "MERGE",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は快晴。昼は曇り。夜は雨。",
    "朝は晴れ。昼は曇り。夜は雪。",
  ],
  [
    "punct of s1 / first word of s2",
    "MERGE",
    "朝は晴れ。夜は雨。",
    "朝は晴れ！夜は雨。",
    "朝は晴れ。夕方は雨。",
  ],
  [
    "delete s2 / append s3",
    "MERGE",
    "朝は晴れ。夜は雨。",
    "朝は晴れ。",
    "朝は晴れ。夜は雨。風が強い。",
  ],
  ["delete s2 / rewrite s2", "ASK", "朝は晴れ。夜は雨。", "朝は晴れ。", "朝は晴れ。夜は雪。"],
  [
    "adjacent paragraphs, single newline",
    "MERGE",
    "朝は晴れ。\n夜は雨。\n",
    "朝は快晴。\n夜は雨。\n",
    "朝は晴れ。\n夜は雪。\n",
  ],
];
for (const [label, want, o, a, b] of cases) {
  const r = merge(o, a, b),
    s = merge(o, b, a);
  const got = r.ask ? "ASK" : "MERGE";
  console.log(
    (got === want ? "  " : "✗ ") + label.padEnd(42),
    got.padEnd(5),
    r.ask ? "" : JSON.stringify(r.text),
    "| symmetric:",
    r.ask === s.ask && r.text === s.text,
  );
}
// Random symmetry: sentence-level edits on a 6-sentence base.
const pool = [
  "朝は晴れ。",
  "昼は曇り。",
  "夜は雨。",
  "風が強い。",
  "猫が鳴く。",
  "本を読む。",
  "茶を飲む。",
];
let seed = 1;
const rnd = (n) => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed % n;
};
const edit = (arr) => {
  const a = [...arr];
  for (let i = 0, k = 1 + rnd(3); i < k; i++) {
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
let asym = 0,
  merged = 0;
for (let i = 0; i < 100_000; i++) {
  const o = Array.from({ length: 6 }, () => pool[rnd(pool.length)]);
  const a = edit(o).join(""),
    b = edit(o).join(""),
    x = merge(o.join(""), a, b),
    y = merge(o.join(""), b, a);
  if (!x.ask) {
    merged++;
  }
  if (x.ask !== y.ask || x.text !== y.text) {
    asym++;
  }
}
console.log("random 100000: merged", merged, "asymmetric", asym);
