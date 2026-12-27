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
    "const ms = Date.parse('2026-12-27');",
  ],
  invalid: [
    { code: "const today = dateInTokyo(new Date());", errors: [/new Date\(\)/] },
    { code: "const today = new globalThis.Date();", errors: [/new Date\(\)/] },
    { code: "const ms = Date.now();", errors: [/Date\.now\(\)/] },
    { code: "const ms = globalThis.Date.now();", errors: [/Date\.now\(\)/] },
    { code: "const text = Date();", errors: [/Date\(\)/] },
    { code: "const ms = performance.now();", errors: [/performance\.now\(\)/] },
    { code: "const today = Temporal.Now.plainDateISO('Asia/Tokyo');", errors: [/Temporal\.Now/] },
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
    "c.redirect('/', 303);",
    "const answer = JSON.stringify(save);",
  ],
  invalid: [
    { code: "c.json({ saved: true });", errors: [/as a number/] },
    { code: "c.json(body, status);", errors: [/as a number/] },
    { code: "c.text('refused');", errors: [/as a number/] },
    { code: "c.json(created, 201);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.json(nothing, 204);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.status(409);", errors: [/hides the status/] },
    { code: "c.body(null, 204);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.body(stream);", errors: [/as a number/] },
    { code: "c.html('<p>x</p>');", errors: [/as a number/] },
    { code: "c.newResponse(null, 201);", errors: ["A success is 200, never another 2xx."] },
    { code: "c.redirect('/');", errors: [/as a number/] },
    { code: "return new Response('x');", errors: [/hc. knows the status/] },
    { code: "return Response.json({ saved: true });", errors: [/hc. knows the status/] },
  ],
});
