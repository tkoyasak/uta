/**
 * A lint rule for the answers of the API. `vite.config.ts` loads this file as an oxlint plugin and
 * says which files it covers. The rule sees the syntax, not the types: a method taken out of the
 * context (`const { json } = c`) passes it.
 */
import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { ESTree } from "vite-plus/lint/plugins";

const GLOBAL_OBJECTS = new Set(["globalThis", "self", "window"]);

/** The name that `node` stands for, also as `globalThis.Response`. */
function nameOf(node: ESTree.Node): string | undefined {
  if (node.type === "Identifier") {
    return node.name;
  }
  if (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "Identifier" &&
    GLOBAL_OBJECTS.has(node.object.name) &&
    node.property.type === "Identifier"
  ) {
    return node.property.name;
  }
  return undefined;
}

/** What `node` calls a method on, and the method, as `c` and `json` in `c.json(...)`. */
function methodOf(node: ESTree.CallExpression): { on: string; method: string } | undefined {
  const { callee } = node;
  if (callee.type !== "MemberExpression" || callee.computed) {
    return undefined;
  }
  const on = nameOf(callee.object);
  return on === undefined || callee.property.type !== "Identifier"
    ? undefined
    : { on, method: callee.property.name };
}

/** The methods of a context that answer, with the place of their status. */
const STATUS_ARGUMENT = new Map([
  ["json", 1],
  ["text", 1],
  ["html", 1],
  ["body", 1],
  ["newResponse", 1],
  ["redirect", 1],
]);

const USE_CONTEXT_MESSAGE = "Answer with `c.json()` or `c.text()`, so that `hc` knows the status.";

/**
 * Every answer names its status as a number, so that `hc` gives each status its own type, and a
 * success is 200.
 */
const statusInResponse = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      NewExpression(node) {
        if (nameOf(node.callee) === "Response") {
          context.report({ node, message: USE_CONTEXT_MESSAGE });
        }
      },
      CallExpression(node) {
        const call = methodOf(node);
        if (call === undefined || GLOBAL_OBJECTS.has(call.on) || call.on === "Date") {
          return;
        }
        if (call.on === "Response") {
          context.report({ node, message: USE_CONTEXT_MESSAGE });
          return;
        }
        if (call.method === "status") {
          context.report({
            node,
            message: `\`${call.on}.status()\` hides the status from \`hc\`. Pass it to \`json()\` or \`text()\` instead.`,
          });
          return;
        }
        const statusIndex = STATUS_ARGUMENT.get(call.method);
        // `c.req.json()` reads the request, and has no argument.
        if (statusIndex === undefined || node.arguments.length === 0) {
          return;
        }
        const status = node.arguments[statusIndex];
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
  rules: { "status-in-response": statusInResponse },
});
