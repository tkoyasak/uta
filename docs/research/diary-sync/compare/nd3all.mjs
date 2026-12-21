import { createRequire } from "node:module";
import { sentences, engines, customMerge } from "./methods.mjs";
const nd3 = createRequire(import.meta.url)("node-diff3");
const cases = [
  [
    "同じ時刻",
    null,
    "会議は10:30から。夜は雨。",
    "会議は11:30から。夜は雨。",
    "会議は10:45から。夜は雨。",
  ],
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
  ["文を削除 / 書き換え", null, "朝は晴れ。夜は雨。", "朝は晴れ。", "朝は晴れ。夜は雪。"],
  [
    "同じ位置に別の文を挿入",
    null,
    "朝は晴れ。夜は雨。",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は晴れ。昼は雪。夜は雨。",
  ],
];
const fns = {
  diff3Merge: (o, a, b) => {
    const r = nd3.diff3Merge(a, o, b);
    return r.some((x) => x.conflict) ? null : r.flatMap((x) => x.ok).join("");
  },
  merge: (o, a, b) => {
    const r = nd3.merge(a, o, b, { stringSeparator: "\u0000" });
    return r.conflict ? null : r.result.join("");
  },
  mergeDigIn: (o, a, b) => {
    const r = nd3.mergeDigIn(a, o, b);
    return r.conflict ? null : r.result.join("");
  },
  mergeDiff3: (o, a, b) => {
    const r = nd3.mergeDiff3(a, o, b);
    return r.conflict ? null : r.result.join("");
  },
  "design (diffIndices)": (o, a, b) => {
    const r = customMerge(engines["node-diff3 diffIndices"])(o, a, b);
    return r.ask ? null : r.units.join("");
  },
};
for (const [n, f] of Object.entries(fns)) {
  console.log(
    n.padEnd(22),
    cases
      .map(([l, want, o, a, b]) => {
        const g = f(sentences(o), sentences(a), sentences(b));
        return g === want ? "○" : g === null ? "聞" : "誤(" + g + ")";
      })
      .join(" "),
  );
}
