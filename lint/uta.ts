import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { ESTree } from "vite-plus/lint/plugins";

const GLOBAL_OBJECTS = new Set(["globalThis", "self", "window"]);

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

const STATUS_ARGUMENT = new Map([
  ["json", 1],
  ["text", 1],
  ["html", 1],
  ["body", 1],
  ["newResponse", 1],
  ["redirect", 1],
]);

const USE_CONTEXT_MESSAGE = "Answer with `c.json()` or `c.text()`, so that `hc` knows the status.";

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
        // Not reported: `c.req.json()` reads the request.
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
