import path from "node:path";
import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { Context, ESTree } from "vite-plus/lint/plugins";

const SRC = path.resolve(import.meta.dirname, "../src");

/**
 * Where a file under `src/` sits, lowest layer first: shared code (`libraries`, `styles`,
 * `components`), then `entities`, `features`, and the app (`routes` and the top-level files). A
 * `slice` is one entity's or one feature's folder.
 */
interface Place {
  layer: "shared" | "entities" | "features" | "app";
  slice?: string;
}

const RANK: Record<Place["layer"], number> = { shared: 0, entities: 1, features: 2, app: 3 };

function placeOf(file: string): Place | undefined {
  const relative = path.relative(SRC, file);
  if (relative.startsWith("..")) {
    return undefined;
  }
  const [top = "", slice] = relative.split(path.sep);
  if (top === "entities" || top === "features") {
    return slice === undefined ? { layer: top } : { layer: top, slice };
  }
  return top === "routes" || slice === undefined ? { layer: "app" } : { layer: "shared" };
}

const name = (place: Place) => (place.slice ? `${place.layer}/${place.slice}` : place.layer);

const layers = defineRule({
  meta: {
    type: "problem",
    messages: {
      upward:
        "{{from}} may not import from {{to}}, a higher layer. Move the shared part down, or compose in src/routes.",
      sibling:
        "{{from}} may not import from {{to}}. Compose slices in src/routes, or move what both need down a layer.",
    },
  },
  create(context: Context) {
    const check = (node: ESTree.Node, source: unknown) => {
      // Every import inside src/ is relative; bare specifiers are packages and virtual modules.
      if (typeof source !== "string" || !source.startsWith(".")) {
        return;
      }
      const from = placeOf(context.filename);
      const to = placeOf(path.resolve(path.dirname(context.filename), source));
      if (from === undefined || to === undefined) {
        return;
      }
      if (RANK[to.layer] > RANK[from.layer]) {
        context.report({ node, messageId: "upward", data: { from: name(from), to: name(to) } });
      } else if (to.layer === from.layer && to.slice !== from.slice) {
        context.report({ node, messageId: "sibling", data: { from: name(from), to: name(to) } });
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
  meta: { name: "uuu" },
  rules: { layers },
});
