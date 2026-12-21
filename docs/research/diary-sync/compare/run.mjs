import {
  sentences,
  engines,
  customMerge,
  whole,
  gitMerge,
  diffyBatch,
  dmpOrig,
  dmpSanitySafe,
} from "./methods.mjs";
const cases = [
  [
    "同じ時刻",
    null,
    "会議は10:30から。夜は雨。",
    "会議は11:30から。夜は雨。",
    "会議は10:45から。夜は雨。",
  ],
  ["同じ日付", null, "12月3日に出発。", "12月5日に出発。", "11月3日に出発。"],
  [
    "挿入の直後の文を書き換え",
    "X。まずい。おいしいご飯晴れ。",
    "X。まずいした今日は。",
    "X。まずい。まずいした今日は。",
    "X。おいしいご飯晴れ。",
  ],
  [
    "隣の文",
    "朝は快晴。昼は薄曇り。夜は雨。",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は快晴。昼は曇り。夜は雨。",
    "朝は晴れ。昼は薄曇り。夜は雨。",
  ],
  [
    "離れた文",
    "朝は快晴。昼は曇り。夜は雪。",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は快晴。昼は曇り。夜は雨。",
    "朝は晴れ。昼は曇り。夜は雪。",
  ],
  [
    "句読点と次の文頭",
    "朝は晴れ！夕方は雨。",
    "朝は晴れ。夜は雨。",
    "朝は晴れ！夜は雨。",
    "朝は晴れ。夕方は雨。",
  ],
  [
    "文を削除 / 末尾に追記",
    "朝は晴れ。風が強い。",
    "朝は晴れ。夜は雨。",
    "朝は晴れ。",
    "朝は晴れ。夜は雨。風が強い。",
  ],
  ["文を削除 / その文を書き換え", null, "朝は晴れ。夜は雨。", "朝は晴れ。", "朝は晴れ。夜は雪。"],
  [
    "隣の段落",
    "朝は快晴。\n夜は雪。\n",
    "朝は晴れ。\n夜は雨。\n",
    "朝は快晴。\n夜は雨。\n",
    "朝は晴れ。\n夜は雪。\n",
  ],
  [
    "同じ位置に別々の文を挿入",
    null,
    "朝は晴れ。夜は雨。",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は晴れ。昼は雪。夜は雨。",
  ],
  [
    "同じ編集を両方で",
    "朝は快晴。夜は雨。",
    "朝は晴れ。夜は雨。",
    "朝は快晴。夜は雨。",
    "朝は快晴。夜は雨。",
  ],
];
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
const N = 100_000,
  triples = Array.from({ length: N }, () => {
    const o = Array.from({ length: 6 }, () => pool[rnd(pool.length)]);
    return [o, edit(o), edit(o)];
  });
const baseline = triples.map(([o, a, b]) =>
  customMerge(engines["node-diff3 diffIndices"])(o, a, b),
);
const key = (r) => (r.ask ? "ASK" : r.units.join(""));

function report(name, f, n = N, batch = null) {
  const row = cases.map(([, want, o, a, b]) => {
    const [x, y] = batch
      ? batch([
          [sentences(o), sentences(a), sentences(b)],
          [sentences(o), sentences(b), sentences(a)],
        ])
      : [f(sentences(o), sentences(a), sentences(b)), f(sentences(o), sentences(b), sentences(a))];
    const ok = want === null ? x.ask : !x.ask && x.units.join("") === want;
    return ok && key(x) === key(y) ? "○" : x.ask ? "聞" : "誤";
  });
  const T = triples.slice(0, n);
  const R = batch ? batch(T) : T.map(([o, a, b]) => f(o, a, b));
  const S = batch ? batch(T.map(([o, a, b]) => [o, b, a])) : T.map(([o, a, b]) => f(o, b, a));
  let asym = 0,
    invented = 0,
    asks = 0,
    agree = 0;
  R.forEach((r, i) => {
    const [o, a, b] = T[i];
    if (key(r) !== key(S[i])) {
      asym++;
    }
    if (r.ask) {
      asks++;
    } else if (r.units.some((u) => !o.includes(u) && !a.includes(u) && !b.includes(u))) {
      invented++;
    }
    if (key(r) === key(baseline[i])) {
      agree++;
    }
  });
  const pct = (k) => ((100 * k) / n).toFixed(1) + "%";
  console.log(
    [
      name.padEnd(46),
      row.join(""),
      `n=${n}`,
      `ask ${pct(asks)}`,
      `asym ${asym}`,
      `invented ${invented}`,
      `=design ${pct(agree)}`,
    ].join("  "),
  );
}
console.log("cases:", cases.map(([l]) => l).join(" / "));
for (const [n, e] of Object.entries(engines)) {
  report("design rule + " + n, customMerge(e));
}
for (const [n, f] of Object.entries(whole)) {
  report(n, f);
}
report("diffy 0.5.2 merge (Rust)", null, N, diffyBatch);
report("git merge-file (myers)", gitMerge(), 2000);
report("git merge-file (histogram)", gitMerge("histogram"), 2000);

report("diff-match-patch 1.0.5 patch onto ours (chars)", dmpOrig, 20_000);
report("@sanity/diff-match-patch (throws counted as ask)", dmpSanitySafe, 20_000);
