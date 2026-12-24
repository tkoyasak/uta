import path from "node:path";
import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { Context, ESTree } from "vite-plus/lint/plugins";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Folders whose code runs in different places, and `shared`, which every one of them may use. */
const PARTS = new Set(["src", "worker", "service-worker", "shared"]);

interface Place {
  part: string;
  name: string;
  /** A place may import only from a lower rank and from itself. */
  rank: number;
}

function placeOf(file: string): Place | undefined {
  const [part = "", top = "", slice] = path.relative(ROOT, file).split(path.sep);
  if (!PARTS.has(part)) {
    return undefined;
  }
  if (part !== "src") {
    return { part, name: part, rank: 0 };
  }
  if (top === "features") {
    return { part, name: slice === undefined ? top : `${top}/${slice}`, rank: 2 };
  }
  if (top === "entries") {
    return { part, name: top, rank: 1 };
  }
  return top === "routes" || slice === undefined
    ? { part, name: "app", rank: 3 }
    : { part, name: "libraries", rank: 0 };
}

const layers = defineRule({
  meta: {
    type: "problem",
    messages: {
      part: "{{from}} may not import from {{to}}, which runs somewhere else. Move what both need to shared/.",
      upward:
        "{{from}} may not import from {{to}}, a higher layer. Move the shared part down, or compose in src/routes.",
      sibling:
        "{{from}} may not import from {{to}}. Compose slices in src/routes, or move what both need down a layer.",
    },
  },
  create(context: Context) {
    const check = (node: ESTree.Node, source: unknown) => {
      if (typeof source !== "string" || !source.startsWith(".")) {
        return;
      }
      const from = placeOf(context.filename);
      const to = placeOf(path.resolve(path.dirname(context.filename), source));
      if (from === undefined || to === undefined) {
        return;
      }
      const data = { from: from.name, to: to.name };
      if (to.part !== from.part) {
        if (to.part !== "shared") {
          context.report({ node, messageId: "part", data });
        }
      } else if (to.rank > from.rank) {
        context.report({ node, messageId: "upward", data });
      } else if (to.rank === from.rank && to.name !== from.name) {
        context.report({ node, messageId: "sibling", data });
      }
    };
    return {
      ImportDeclaration: (node) => check(node.source, node.source.value),
      ExportNamedDeclaration: (node) => node.source && check(node.source, node.source.value),
      ExportAllDeclaration: (node) => check(node.source, node.source.value),
      ImportExpression: (node) =>
        node.source.type === "Literal" && check(node.source, node.source.value),
    };
  },
});

export default definePlugin({
  meta: { name: "uta" },
  rules: { layers },
});
