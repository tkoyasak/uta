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
ones (`markUnstored` beside `markedDates`). Tests in `tests/` cover pure
logic, config and the lint rule only: no D1, no E2E.
`docs/research/diary-sync/ack/app-check.mjs` drives the sync server of a
running `vpr dev`.

The file suffix says where the code runs.

- `<name>.functions.ts`: server functions (`createServerFn`), the way UI code
  reaches the server, except for sync. `src/server.ts` sends `/sync/*` to a
  Hono app instead: the Yjs WebSocket cannot go through a server function.
- `<name>.server.ts`: server only, such as the D1 queries. TanStack Start's
  import protection fails the build if one reaches the client bundle.
- `<name>.ts`: runs anywhere: types, ArkType input schemas, pure logic. Input
  schemas live here because `@ark/aot` can't precompile a definition inside a
  module TanStack Start rewrites (`*.functions.ts`).

## Rendering

The Worker answers every page with the same shell: the root route, without
any route's content or loader data. Routes, their loaders and their redirects
run on the device, so that a service worker can open any date from one cached
shell without the network. TanStack Start's SPA mode gives the shell under
`vite dev`. For a build, `vite.config.ts` defines `process.env.TSS_SHELL` for
the Worker, which SPA mode leaves unset there.

`sw/plugin.ts` writes the service worker into a build from `sw/sw.js` and
the list of the build's files. The worker caches those files and the shell
when it installs. It asks the network first for a page, so a lapsed Access
session reaches the login page, and serves the shell when the network fails.
It registers only in a build, so testing it needs `vpr build` and
`vp preview`.

## Styling

- ui-sdk is unstyled. Plain CSS styles it, keyed on ui-sdk's `data-*` state
  attributes. Each component imports its own `.css` file next to it, and
  the route's chunk loads that CSS before the route renders.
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
  database `db/dev.sqlite` (ignored; `vpr db:dev` creates and migrates it),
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
- Local: `vpr db:dev` and `vpr db:migrate:local` once, then `vpr dev`. D1
  state lives in `.cloudflare/state/`, apart from `db/dev.sqlite`.

## Tooling

- `pnpm-workspace.yaml` sets `minimumReleaseAge` (7 days), and the owner's
  pnpm config sets `trustPolicy: no-downgrade`, so a newly published version
  may be skipped or rejected.

## Deploy

- Manual from the owner's machine: `vpr deploy` applies remote D1
  migrations, then runs `cf deploy`. There is no CI.
- Served only at `uta.tkoyasak.dev`; see [auth.md](auth.md).
