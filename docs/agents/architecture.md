# Architecture

`package.json`, `vite.config.ts` and `cloudflare.config.ts` show the stack and
its versions. This doc records what they don't explain.

## Code layout

`src/` has four layers. A module imports from its own slice or from a lower
layer, never from a sibling slice or a higher layer. The `uta/layers` lint rule
(`lint/layers.ts`) enforces this.

1. `src/routes/` and the files at the top of `src/`: route definitions and the
   pages that compose features. The entry page in `src/routes/$date.tsx` puts
   the editor, the palette and the calendar together.
2. `src/features/<name>/`: one slice per user-facing feature (`editor`,
   `calendar`, `palette`).
3. `src/entities/<name>/`: one slice per kind of stored data that several
   features use. `entries` holds the entry types, input schemas, save rules,
   queries and server functions.
4. `src/libraries/`, `src/styles/` and `src/components/`: code shared by every
   layer.

Code that one feature uses stays in that feature. Move it down a layer when a
second feature needs it.

Inside a slice, decisions are pure functions that take what they read as
arguments, such as `today` or `now`. Side effects stay in `.server.ts` and
`.functions.ts` files, in components, and in small functions next to the pure
ones (`readDraft` beside `shouldOfferRestore`). Tests in `tests/` cover pure
logic, autosave on a fake clock, config and the lint rule only: no D1, no E2E.
`tests/autosave.oracle.property.test.ts` is a TanStack Oracles property test;
`pnpm exec oracle-gaps --package . --source src/features/editor/autosave.ts`
runs it against mutants of autosave and reports what no law catches.

The file suffix says where the code runs.

- `<name>.functions.ts`: server functions (`createServerFn`), the only way UI
  code reaches the server. There are no HTTP API routes.
- `<name>.server.ts`: server only, such as the D1 queries. TanStack Start's
  import protection fails the build if one reaches the client bundle.
- `<name>.ts`: runs anywhere: types, ArkType input schemas, pure logic. Input
  schemas live here because `@ark/aot` can't precompile a definition inside a
  module TanStack Start rewrites (`*.functions.ts`).

## Styling

- ui-sdk is unstyled. Plain CSS styles it, keyed on ui-sdk's `data-*` state
  attributes. Each component imports its own `.css` file next to it;
  TanStack Start puts a route's CSS in the server-rendered page, so there is
  no flash of unstyled content.
- `src/styles/global.css` holds what every layer shares: the tokens as custom
  properties (dark mode through `light-dark()`), the page defaults and the
  `button` classes. The root route links it with `?url`.
- Class names are global, so each one starts with its component's name
  (`calendar-day`, `palette-item`).
- The editor is CodeMirror 6 with `markdownLanguage` only, not `markdown()`,
  which bundles the HTML, CSS and JS languages. Its DOM is CodeMirror's, so
  the editor styles it with `EditorView.theme` and a `HighlightStyle` that
  read the same custom properties.

## Database

- D1 queries are `.sql` files next to the feature's `.server.ts`
  (`src/entities/<name>/queries/`), run on `env.DB` by Reylo. `reylo/vite`
  loads them; Reylo's TypeScript content mapper types them from the dev
  database `db/dev.sqlite` (ignored; `pnpm db:dev` creates and migrates it),
  so the type check fails until it exists.
  - `tsconfig.json` spells out the mapper's `extensions`, which the
    TypeScript 7.1 beta bundled in `vp check` requires.
  - `vite.config.ts` sets `TSRS_LINT_RUN_EXTERNAL_CODE=1`, that build's
    stand-in for `tsc --runExternalCode`; oxlint gives it no flag.
  - `vp check` drops errors inside a `.sql` file (the query types as
    `unknown`), so `vpr db:analyze` runs `reylo analyze src`, and the
    pre-commit hook runs `reylo analyze` on the staged queries.
- Reylo Migrate (`.reylo.yaml`, `dir: db`) owns the schema: `db/schema.sql`,
  `db/migrations/*.sql` and their order in `db/reylo.lock`.
  `cf d1 migrations apply --dir db/migrations` (the `db:migrate` scripts) runs
  them on D1, which records each by file name in `d1_migrations`.
- Local: `pnpm db:dev` and `pnpm db:migrate:local` once, then `pnpm dev`. D1
  state lives in `.cloudflare/state/`, apart from `db/dev.sqlite`.

## Tooling

- `pnpm-workspace.yaml` sets `minimumReleaseAge` (7 days), and the owner's
  pnpm config sets `trustPolicy: no-downgrade`, so a newly published version
  may be skipped or rejected. `@tanstack/oracles` is exempt from the release
  age.

## Deploy

- Manual from the owner's machine: `pnpm run deploy` applies remote D1
  migrations, then runs `cf deploy`. There is no CI.
- Served only at `uta.tkoyasak.dev`; see [auth.md](auth.md).
