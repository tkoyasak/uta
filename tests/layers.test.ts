import path from "node:path";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../lint/layers";

RuleTester.describe = describe;
RuleTester.it = it;

const file = (relative: string) => path.resolve(import.meta.dirname, "../src", relative);

new RuleTester().run("layers", plugin.rules.layers, {
  valid: [
    {
      filename: file("routes/$date.tsx"),
      code: 'import "../features/editor/components/EntryEditor";',
    },
    { filename: file("features/editor/components/EntryEditor.tsx"), code: 'import "../draft";' },
    {
      filename: file("features/editor/draft.ts"),
      code: 'import "../../entities/entries/entries";',
    },
    { filename: file("entities/entries/entries.ts"), code: 'import "../../libraries/date";' },
    { filename: file("styles/buttons.ts"), code: 'import "./tokens.stylex";' },
    { filename: file("libraries/date.ts"), code: 'import "../styles/tokens.stylex";' },
    {
      filename: path.resolve(import.meta.dirname, "x.test.ts"),
      code: 'import "../src/routes/$date";',
    },
  ],
  invalid: [
    {
      name: "a feature importing another feature",
      filename: file("features/editor/components/EntryEditor.tsx"),
      code: 'import { CalendarPopup } from "../../calendar/components/CalendarPopup";',
      errors: [
        { messageId: "sibling", data: { from: "features/editor", to: "features/calendar" } },
      ],
    },
    {
      name: "an entity importing a feature",
      filename: file("entities/entries/entries.ts"),
      code: 'export * from "../../features/editor/draft";',
      errors: [{ messageId: "upward", data: { from: "entities/entries", to: "features/editor" } }],
    },
    {
      name: "shared code importing an entity",
      filename: file("libraries/date.ts"),
      code: 'const entries = import("../entities/entries/entries");',
      errors: [{ messageId: "upward", data: { from: "shared", to: "entities/entries" } }],
    },
    {
      name: "a feature importing a route",
      filename: file("features/palette/palette.ts"),
      code: 'export { Route } from "../../routes/$date";',
      errors: [{ messageId: "upward", data: { from: "features/palette", to: "app" } }],
    },
  ],
});
