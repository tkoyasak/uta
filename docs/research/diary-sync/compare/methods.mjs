import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const nd3 = require("node-diff3");
const axo = require("diff3");
const twm = require("three-way-merge");
const jsdiff = require("diff");
const fmd = require("fast-myers-diff");
const jest = require("@jest/diff-sequences").default;
const fad = require("fast-array-diff");
const dmp = require("@sanity/diff-match-patch");

export const sentences = (s) => s.match(/[^。！？\n]*(?:[。！？]+|\n|$)/g).filter(Boolean);
const enc = (u) => u.map((x) => JSON.stringify(x) + "\n").join("");
const dec = (t) =>
  t
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

// --- engines: base units o, side units x -> hunks {s,e,ins} on o
const norm = (hs) => {
  const out = [];
  for (const h of hs.sort((p, q) => p.s - q.s)) {
    const l = out.at(-1);
    if (l && l.e === h.s) {
      l.e = h.e;
      l.ins = [...l.ins, ...h.ins];
    } else {
      out.push({ ...h, ins: [...h.ins] });
    }
  }
  return out;
};
export const engines = {
  "node-diff3 diffIndices": (o, x) =>
    norm(
      nd3
        .diffIndices(o, x)
        .map((h) => ({ s: h.buffer1[0], e: h.buffer1[0] + h.buffer1[1], ins: h.buffer2Content })),
    ),
  "jsdiff diffArrays": (o, x) => {
    const hs = [];
    let i = 0;
    for (const c of jsdiff.diffArrays(o, x)) {
      if (c.removed) {
        hs.push({ s: i, e: i + c.count, ins: [] });
        i += c.count;
      } else if (c.added) {
        hs.push({ s: i, e: i, ins: c.value });
      } else {
        i += c.count;
      }
    }
    return norm(hs);
  },
  "fast-myers-diff": (o, x) =>
    norm([...fmd.diff(o, x)].map(([sx, ex, sy, ey]) => ({ s: sx, e: ex, ins: x.slice(sy, ey) }))),
  "@jest/diff-sequences": (o, x) => {
    const hs = [];
    let ai = 0,
      bi = 0;
    const gap = (a, b) => {
      if (a > ai || b > bi) {
        hs.push({ s: ai, e: a, ins: x.slice(bi, b) });
      }
    };
    jest(
      o.length,
      x.length,
      (a, b) => o[a] === x[b],
      (n, a, b) => {
        gap(a, b);
        ai = a + n;
        bi = b + n;
      },
    );
    gap(o.length, x.length);
    return norm(hs);
  },
  "fast-array-diff getPatch": (o, x) =>
    norm(
      fad
        .getPatch(o, x)
        .map((p) =>
          p.type === "remove"
            ? { s: p.oldPos, e: p.oldPos + p.items.length, ins: [] }
            : { s: p.oldPos, e: p.oldPos, ins: p.items },
        ),
    ),
};

// --- the design's merge rule over any engine
const same = (h, k) => h.s === k.s && h.e === k.e && h.ins.join("\0") === k.ins.join("\0");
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
export const customMerge = (eng) => (o, a, b) => {
  const A = eng(o, a),
    B = eng(o, b);
  if (A.some((h) => B.some((k) => clash(h, k)))) {
    return { ask: true };
  }
  const all = [...A, ...B.filter((k) => !A.some((h) => same(h, k)))].sort(
    (h, k) => h.s - k.s || h.e - h.s - (k.e - k.s),
  );
  const out = [];
  let at = 0;
  for (const h of all) {
    out.push(...o.slice(at, h.s), ...h.ins);
    at = Math.max(at, h.e);
  }
  out.push(...o.slice(at));
  return { ask: false, units: out };
};

// --- whole-merge libraries, fed sentence units
const regions = (rs) =>
  rs.some((r) => r.conflict) ? { ask: true } : { ask: false, units: rs.flatMap((r) => r.ok) };
export const whole = {
  "node-diff3 diff3Merge": (o, a, b) => regions(nd3.diff3Merge(a, o, b)),
  "node-diff3 diff3Merge (excludeFalseConflicts)": (o, a, b) =>
    regions(nd3.diff3Merge(a, o, b, { excludeFalseConflicts: true })),
  "diff3 (isomorphic-git)": (o, a, b) => regions(axo(a, o, b)),
  "three-way-merge": (o, a, b) => {
    const r = twm.merge(enc(o), enc(a), enc(b));
    return r.conflict ? { ask: true } : { ask: false, units: dec(r.joinedResults()) };
  },
};
// External processes: batched where possible.
const dir = mkdtempSync(tmpdir() + "/m3-");
export const gitMerge = (algo) => (o, a, b) => {
  writeFileSync(dir + "/o", enc(o));
  writeFileSync(dir + "/a", enc(a));
  writeFileSync(dir + "/b", enc(b));
  const r = spawnSync(
    "git",
    [
      "merge-file",
      "-p",
      ...(algo ? ["--diff-algorithm=" + algo] : []),
      dir + "/a",
      dir + "/o",
      dir + "/b",
    ],
    { encoding: "utf8" },
  );
  return r.status === 0 ? { ask: false, units: dec(r.stdout) } : { ask: true };
};
const DIFFY = new URL("./diffy/target/release/diffymerge", import.meta.url).pathname;
export const diffyBatch = (triples) =>
  execFileSync(DIFFY, {
    input: triples.map(([o, a, b]) => JSON.stringify([enc(o), enc(a), enc(b)])).join("\n") + "\n",
    maxBuffer: 1 << 30,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .map((l) => {
      const r = JSON.parse(l);
      return r.ask ? { ask: true } : { ask: false, units: dec(r.text) };
    });
// Patch approach, at characters: theirs' patch applied onto ours.
export const dmpApply = (o, a, b) => {
  const [t, ok] = dmp.applyPatches(dmp.makePatches(o.join(""), b.join("")), a.join(""));
  return ok.every(Boolean) ? { ask: false, units: sentences(t) } : { ask: true };
};
const DMP = require("diff-match-patch");
const g = new DMP();
export const dmpOrig = (o, a, b) => {
  const [t, ok] = g.patch_apply(g.patch_make(o.join(""), b.join("")), a.join(""));
  return ok.every(Boolean) ? { ask: false, units: sentences(t) } : { ask: true };
};
export const dmpSanitySafe = (o, a, b) => {
  try {
    return dmpApply(o, a, b);
  } catch {
    return { ask: true, threw: true };
  }
};
