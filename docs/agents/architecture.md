# Architecture

`package.json`, `vite.config.ts` and `void.config.ts` show the stack and its
versions. This doc records what they don't explain.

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
   features use. `entries` holds the entry types, input schemas, save rules
   and queries.
4. `src/libraries/`, `src/styles/` and `src/components/`: code shared by every
   layer.

Code that one feature uses stays in that feature. Move it down a layer when a
second feature needs it.

Inside a slice, decisions are pure functions that take what they read as
arguments, such as `today` or `now`. Side effects stay in `.server.ts` files,
in `routes/api/`, in components, and in small functions next to the pure ones
(`readDraft` beside `shouldOfferRestore`). Tests in `tests/` cover pure
logic, autosave on a fake clock, config and the lint rule only: no D1, no E2E.
`tests/autosave.oracle.property.test.ts` is a TanStack Oracles property test;
`pnpm exec oracle-gaps --package . --source src/features/editor/autosave.ts`
runs it against mutants of autosave and reports what no law catches.

The page is a client-only SPA. The device runs the routes in `src/routes/`
(TanStack Router), their redirects and their loaders. The Worker answers only
the HTTP API in `routes/api/` (Void routes). UI code calls it with `fetch` from
`void/client`, which type-checks the path, params, query and body against each
route's validator.

The file suffix says where the code runs.

- `routes/api/**/*.ts`: the API, one file per path. Each handler checks its
  input with `defineHandler.withValidator` and an ArkType schema from the
  entity, then calls the entity's `.server.ts` functions.
- `<name>.server.ts`: server only, such as the D1 queries. Only `routes/api/`
  imports it, and lint (`no-restricted-imports`) rejects any other importer of
  it or of `void/db`.
- `<name>.ts`: runs anywhere: types, ArkType input schemas, pure logic.
  `@ark/aot` precompiles the schemas at build time, so ArkType's parser ships
  neither to the device nor to the Worker.

## Serving

`index.html` is the only page. Cloudflare's asset layer answers every request
outside `/api` and `/__void` itself, and returns `index.html` for any path that
is not a file, so opening a page never runs the Worker. Void chooses this
layout (`not_found_handling: "single-page-application"`, `run_worker_first`
limited to `/api` and `/__void`) only while the app has no `middleware/`, no
`pages/`, no route outside `routes/api/`, no edge rules and no `void/live`.

## Styling

- ui-sdk is unstyled. Plain CSS styles it, keyed on ui-sdk's `data-*` state
  attributes. Each component imports its own `.css` file next to it.
- `src/styles/global.css` holds what every layer shares: the tokens as custom
  properties (dark mode through `light-dark()`), the page defaults and the
  `button` classes. `src/main.tsx` imports it.
- Class names are global, so each one starts with its component's name
  (`calendar-day`, `palette-item`).
- The editor is CodeMirror 6 with `markdownLanguage` only, not `markdown()`,
  which bundles the HTML, CSS and JS languages. Its DOM is CodeMirror's, so
  the editor styles it with `EditorView.theme` and a `HighlightStyle` that
  read the same custom properties.

## Database

- `db/schema.ts` declares the tables with `void/schema-d1`, and `.server.ts`
  files query them with Drizzle through `db` from `void/db`. `@schema` is
  Void's alias for `db/schema.ts`.
- `vpr db:generate` (`void db generate`) writes a migration into
  `db/migrations/`, with Drizzle's snapshots in `db/migrations/meta/`.
  `vpr db:migrate` applies pending migrations to the local D1, and
  `vpr deploy` applies them to the remote one.
- Drizzle cannot declare `STRICT` tables, so the column types are checked by
  Drizzle's types and not by SQLite.
- Local: `vpr db:migrate` once, then `vpr dev`. The local D1 lives in
  `.void/`, so deleting `.void/` also deletes the local entries.

## Tooling

- `pnpm-workspace.yaml` sets `minimumReleaseAge` (7 days), and the owner's
  pnpm config sets `trustPolicy: no-downgrade`, so a newly published version
  may be skipped or rejected. Void, Vite+, Vitest, Cloudflare, TypeScript,
  oxc and Hono packages are exempt from the release age
  (`minimumReleaseAgeExclude`), because Void pins exact versions of them
  within days of their release.
- Void writes `.void/` (generated types and the local D1) and
  `.void-wrangler.jsonc`; both are ignored. `tsconfig.json` extends
  `.void/tsconfig.json`, so run `vp install` (its `prepare` script runs
  `void prepare`) before `vp check` on a fresh checkout.

## Deploy

- Manual from the owner's machine: `vpr deploy` runs
  `void deploy --platform cloudflare`, which applies remote D1 migrations and
  then uploads the Worker. There is no CI.
- `void.config.ts` names no D1 database: `void deploy` creates it on the
  first deploy and binds it as `DB`. It records Cloudflare resource ids in
  `void.lock.json`. Commit that file whenever a deploy changes it.
- Served only at `uta.tkoyasak.dev`; see [auth.md](auth.md).
