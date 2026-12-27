import { describe, it } from "vite-plus/test";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import plugin from "../../lint/uta";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const rule = (name: string) => {
  const found = plugin.rules[name];
  if (found === undefined) {
    throw new Error(`No rule ${name}`);
  }
  return found;
};

tester.run("no-clock", rule("no-clock"), {
  valid: [
    "const today = dateInTokyo(now());",
    // With an argument, it reads no clock.
    "const day = new Date(Date.UTC(2026, 0, 1));",
    "const at = new Date('2026-12-27T03:00:00Z');",
  ],
  invalid: [
    { code: "const today = dateInTokyo(new Date());", errors: [/new Date\(\)/] },
    { code: "const ms = Date.now();", errors: [/Date\.now\(\)/] },
  ],
});

tester.run("status-in-response", rule("status-in-response"), {
  valid: [
    "c.json({ saved: true }, 200);",
    "c.json(refusal, 409);",
    `c.text("Only Uta's own page may use this API", 403);`,
    // A request's body, not an answer.
    "const body = await c.req.json();",
    "const asked = c.req.valid('json');",
    "c.header('cache-control', 'no-store');",
  ],
  invalid: [
    { code: "c.json({ saved: true });", errors: [/as a number/] },
    { code: "c.json(body, status);", errors: [/as a number/] },
    { code: "c.text('refused');", errors: [/as a number/] },
    { code: "c.json(created, 201);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.json(nothing, 204);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.status(409);", errors: [/hides the status/] },
  ],
});
