import path from "node:path";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../lint/layers";

RuleTester.describe = describe;
RuleTester.it = it;

const at = (relative: string) => path.resolve(import.meta.dirname, "..", relative);
const file = (relative: string) => at(`src/${relative}`);

new RuleTester().run("layers", plugin.rules.layers, {
  valid: [
    {
      filename: file("routes/$date.tsx"),
      code: 'import "../features/editor/EntryEditor";',
    },
    { filename: file("features/editor/EntryEditor.tsx"), code: 'import "./draft";' },
    {
      filename: file("features/editor/draft.ts"),
      code: 'import "../../entities/entries/entries";',
    },
    { filename: file("entities/entries/entries.ts"), code: 'import "../../libraries/date";' },
    { filename: file("libraries/date.ts"), code: 'import "../styles/global.css";' },
    { filename: file("libraries/date.ts"), code: 'import "../../shared/date";' },
    { filename: at("worker/diary.ts"), code: 'import "../shared/protocol";' },
    { filename: at("worker/tables/first.ts"), code: 'import "../index";' },
    {
      filename: at("tests/x.test.ts"),
      code: 'import "../src/routes/$date"; import "../worker/diary";',
    },
  ],
  invalid: [
    {
      name: "a feature importing another feature",
      filename: file("features/editor/EntryEditor.tsx"),
      code: 'import { CalendarPopup } from "../calendar/CalendarPopup";',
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
      name: "a library importing an entity",
      filename: file("libraries/date.ts"),
      code: 'const entries = import("../entities/entries/entries");',
      errors: [{ messageId: "upward", data: { from: "libraries", to: "entities/entries" } }],
    },
    {
      name: "a feature importing a route",
      filename: file("features/palette/palette.ts"),
      code: 'export { Route } from "../../routes/$date";',
      errors: [{ messageId: "upward", data: { from: "features/palette", to: "app" } }],
    },
    {
      name: "the Worker importing the page's code",
      filename: at("worker/diary.ts"),
      code: 'import type { Contents } from "../src/entities/entries/unsent";',
      errors: [{ messageId: "part", data: { from: "worker", to: "entities/entries" } }],
    },
    {
      name: "the page importing the Worker's code",
      filename: file("routes/$date.tsx"),
      code: 'import { Diary } from "../../worker/diary";',
      errors: [{ messageId: "part", data: { from: "app", to: "worker" } }],
    },
    {
      name: "shared code importing the page's code",
      filename: at("shared/date.ts"),
      code: 'import { formatEntryDate } from "../src/libraries/date";',
      errors: [{ messageId: "part", data: { from: "shared", to: "libraries" } }],
    },
  ],
});
