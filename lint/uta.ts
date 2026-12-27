/**
 * Lint rules for the conventions in docs/agents/api.md. `vite.config.ts` loads this file as an
 * oxlint plugin and says which files each rule covers. The rules see the syntax, not the types.
 */
import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { ESTree } from "vite-plus/lint/plugins";

/** The method that `node` calls on a plain name, as `json` in `c.json(...)`, but not in `c.req.json()`. */
function methodOnName(node: ESTree.CallExpression): { on: string; method: string } | undefined {
  const { callee } = node;
  if (
    callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    callee.property.type === "Identifier"
  ) {
    return { on: callee.object.name, method: callee.property.name };
  }
  return undefined;
}

/** The clock is read in one place, so that tests can fix the time. */
const noClock = defineRule({
  meta: { type: "problem" },
  create(context) {
    const report = (node: ESTree.Node, what: string) =>
      context.report({
        node,
        message: `${what} reads the clock. Use the \`now\` that \`buildApp\` is given, so that tests can fix the time.`,
      });
    return {
      NewExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "Date" &&
          node.arguments.length === 0
        ) {
          report(node, "`new Date()`");
        }
      },
      CallExpression(node) {
        const call = methodOnName(node);
        if (call?.on === "Date" && call.method === "now") {
          report(node, "`Date.now()`");
        }
      },
    };
  },
});

const RESPONSES = new Set(["json", "text"]);

/**
 * Every answer names its status as a number, so that `hc` gives each status its own type, and a
 * success is 200.
 */
const statusInResponse = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      CallExpression(node) {
        const call = methodOnName(node);
        if (call === undefined || call.on === "Date") {
          return;
        }
        if (call.method === "status") {
          context.report({
            node,
            message: `\`${call.on}.status()\` hides the status from \`hc\`. Pass it to \`json()\` or \`text()\` instead.`,
          });
          return;
        }
        if (!RESPONSES.has(call.method) || node.arguments.length === 0) {
          return;
        }
        const status = node.arguments[1];
        if (status?.type !== "Literal" || typeof status.value !== "number") {
          context.report({
            node,
            message: `Pass the status to \`${call.method}()\` as a number, so that \`hc\` knows it.`,
          });
        } else if (status.value >= 200 && status.value < 300 && status.value !== 200) {
          context.report({ node: status, message: "A success is 200, never another 2xx." });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "uta" },
  rules: { "no-clock": noClock, "status-in-response": statusInResponse },
});
