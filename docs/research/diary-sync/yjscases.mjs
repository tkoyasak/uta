// Same cases as sentcheck.mjs, merged by Yjs: each side's edit is applied as minimal character ops, as an editor would.
import { Doc, applyUpdate, encodeStateAsUpdate } from "yjs";
import { diffChars } from "diff";
const cases = [
  [
    "same word: time",
    "会議は10:30から。夜は雨。",
    "会議は11:30から。夜は雨。",
    "会議は10:45から。夜は雨。",
  ],
  ["same word: date", "12月3日に出発。", "12月5日に出発。", "11月3日に出発。"],
  [
    "insert before a sentence the other rewrote",
    "X。まずいした今日は。",
    "X。まずい。まずいした今日は。",
    "X。おいしいご飯晴れ。",
  ],
  [
    "adjacent sentences",
    "朝は晴れ。昼は曇り。夜は雨。",
    "朝は快晴。昼は曇り。夜は雨。",
    "朝は晴れ。昼は薄曇り。夜は雨。",
  ],
  [
    "punct of s1 / first word of s2",
    "朝は晴れ。夜は雨。",
    "朝は晴れ！夜は雨。",
    "朝は晴れ。夕方は雨。",
  ],
  ["delete s2 / append s3", "朝は晴れ。夜は雨。", "朝は晴れ。", "朝は晴れ。夜は雨。風が強い。"],
  ["delete s2 / rewrite s2", "朝は晴れ。夜は雨。", "朝は晴れ。", "朝は晴れ。夜は雪。"],
  ["both rewrite one sentence", "今日は疲れた。", "今日はとても疲れた。", "今日は少し眠い。"],
];
const edit = (text, target) => {
  let at = 0;
  for (const p of diffChars(text.toString(), target)) {
    if (p.added) {
      text.insert(at, p.value);
      at += p.value.length;
    } else if (p.removed) {
      text.delete(at, p.value.length);
    } else {
      at += p.value.length;
    }
  }
};
for (const [label, base, ours, theirs] of cases) {
  const seed = new Doc();
  seed.getText("b").insert(0, base);
  const init = encodeStateAsUpdate(seed);
  const [a, b] = [new Doc(), new Doc()];
  applyUpdate(a, init);
  applyUpdate(b, init);
  edit(a.getText("b"), ours);
  edit(b.getText("b"), theirs);
  applyUpdate(a, encodeStateAsUpdate(b));
  applyUpdate(b, encodeStateAsUpdate(a));
  console.log(
    label.padEnd(44),
    a.getText("b").toString(),
    a.getText("b").toString() === b.getText("b").toString() ? "" : "DIVERGED",
  );
}
