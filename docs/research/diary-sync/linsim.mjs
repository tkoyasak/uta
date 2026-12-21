// Simulates the revised design: linear history, server compare-and-append, sentence merge, first-save rule.
import { createHash } from "node:crypto";
import { merge } from "./sentmerge.mjs";
const idOf = (parent, body) =>
  createHash("sha256")
    .update(JSON.stringify([parent, body]))
    .digest("hex")
    .slice(0, 10);
const pool = [
  "朝は晴れ。",
  "昼は曇り。",
  "夜は雨。",
  "風が強い。",
  "猫が鳴く。",
  "本を読む。",
  "茶を飲む。",
  "\n",
];
let seed = Number(process.argv[2] ?? 1);
const rnd = (n) => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed % n;
};
const split = (s) => s.match(/[^。！？\n]*(?:[。！？]+|\n|$)/g).filter(Boolean);
function typeInto(t) {
  const a = split(t);
  const op = rnd(3),
    p = rnd(a.length + 1);
  if (op === 0 || !a.length) {
    a.splice(p, 0, pool[rnd(pool.length)]);
  } else if (op === 1) {
    a.splice(Math.min(p, a.length - 1), 1);
  } else {
    a[Math.min(p, a.length - 1)] = pool[rnd(pool.length)];
  }
  return a.join("");
}
function run(steps) {
  const server = { revs: new Map(), head: null, log: [] };
  const body = (id) => (id === null ? "" : server.revs.get(id).body);
  // Device: base = last server revision it built on; text = working copy; pending = revision not yet accepted.
  const devs = [0, 1].map(() => ({
    base: null,
    text: "",
    pending: null,
    online: true,
    asks: 0,
    sent: [],
  }));
  const accept = (r) => {
    // compare-and-append; idempotent by id
    if (server.revs.has(r.id)) {
      return "ok";
    }
    if (r.parent !== server.head) {
      return "stale";
    }
    server.revs.set(r.id, r);
    server.head = r.id;
    server.log.push(r.id);
    return "ok";
  };
  const commit = (d) => {
    if (d.text !== body(d.base)) {
      d.pending = { id: idOf(d.base, d.text), parent: d.base, body: d.text };
    }
  };
  const rebase = (d) => {
    // the only reconciliation rule: bring the working copy onto the server head
    const h = server.head;
    if (h === d.base) {
      return;
    }
    const theirs = body(h);
    let next;
    if (d.text === body(d.base)) {
      next = theirs;
    } // fast-forward
    else if (d.base === null) {
      next = theirs.trim() === "" ? d.text : d.text === theirs ? theirs : theirs + "\n\n" + d.text;
    } // first-save rule
    else {
      const m = merge(body(d.base), d.text, theirs);
      if (m.ask) {
        d.asks++;
        next = d.text;
      } else {
        next = m.text;
      }
    } // ask: the user keeps theirs-plus-ours as typed (sim: ours)
    d.base = h;
    d.text = next;
    d.pending = null;
    commit(d);
  };
  const push = (d) => {
    if (!d.pending || !d.online) {
      return;
    }
    d.sent.push(d.pending);
    if (accept(d.pending) === "ok") {
      d.base = d.pending.id;
      d.pending = null;
    } else {
      rebase(d);
    }
  };
  for (let i = 0; i < steps; i++) {
    const d = devs[rnd(2)],
      op = rnd(10);
    if (op < 4) {
      d.text = typeInto(d.text);
    } else if (op < 6) {
      commit(d);
    } else if (op < 8) {
      push(d);
      if (d.online) {
        rebase(d);
      }
    } else if (op === 8) {
      d.online = !d.online;
    } else if (d.sent.length) {
      accept(d.sent[rnd(d.sent.length)]);
    } // duplicate or late delivery
  }
  for (const d of devs) {
    d.online = true;
  }
  for (let k = 0; k < 6; k++) {
    for (const d of devs) {
      commit(d);
      push(d);
      rebase(d);
    }
  }
  // Checks
  const linear = server.log.every(
    (id, i) => server.revs.get(id).parent === (i ? server.log[i - 1] : null),
  );
  const converged = devs.every(
    (d) => d.base === server.head && d.text === body(server.head) && !d.pending,
  );
  return { linear, converged, revs: server.log.length, asks: devs[0].asks + devs[1].asks };
}
let bad = 0,
  asks = 0,
  revs = 0;
for (let s = 1; s <= 2000; s++) {
  seed = s;
  const r = run(300);
  asks += r.asks;
  revs += r.revs;
  if (!r.linear || !r.converged) {
    bad++;
    if (bad < 4) {
      console.log("seed", s, r);
    }
  }
}
console.log("2000 runs x 300 steps: failures", bad, "| accepted revisions", revs, "| asks", asks);
