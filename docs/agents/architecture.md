# Architecture

`package.json`, `vite.config.ts` and `cloudflare.config.ts` show the stack and
its versions. This doc records what they don't explain.

## Code layout

One folder per feature under `src/features/`; the file suffix says where the
code runs.

- `<name>.functions.ts`: server functions (`createServerFn`), the only way UI
  code reaches the server. There are no HTTP API routes.
- `<name>.server.ts`: server only, such as the D1 queries. TanStack Start's
  import protection fails the build if one reaches the client bundle.
- `<name>.ts`: runs anywhere: types, ArkType input schemas, pure logic. Input
  schemas live here because `@ark/aot` can't precompile a definition inside a
  module TanStack Start rewrites (`*.functions.ts`).
- `src/libraries/` holds code shared by every feature, with the same suffixes.
  `src/routes/` holds route definitions only.
- Tests in `tests/` cover pure logic and config only: no D1, no E2E.

## Styling

- ui-sdk is unstyled. StyleX styles it, keyed on ui-sdk's `data-*` state
  attributes; tokens and dark mode are in `src/styles/tokens.stylex.ts`.
- The editor is CodeMirror 6 with `markdownLanguage` only, not `markdown()`,
  which bundles the HTML, CSS and JS languages. StyleX can't reach
  CodeMirror's DOM, so the editor uses `EditorView.theme` and a
  `HighlightStyle` built from the StyleX tokens.

## Database

- D1 queries are `.sql` files next to the feature's `.server.ts`
  (`src/features/<name>/queries/`), run on `env.DB` by Reylo. `reylo/vite`
  loads them; Reylo's TypeScript content mapper types them from the dev
  database `db/dev.sqlite` (ignored; `pnpm db:dev` creates and migrates it),
  so the type check fails until it exists.
  - `tsconfig.json` spells out the mapper's `extensions`, which the
    TypeScript 7.1 beta bundled in `vp check` requires.
  - `vite.config.ts` sets `TSRS_LINT_RUN_EXTERNAL_CODE=1`, that build's
    stand-in for `tsc --runExternalCode`; oxlint gives it no flag.
  - `vp check` drops errors inside a `.sql` file (the query types as
    `unknown`), so `pnpm check` also runs `reylo analyze src`.
- Reylo Migrate (`.reylo.yaml`, `dir: db`) owns the schema: `db/schema.sql`,
  `db/migrations/*.sql` and their order in `db/reylo.lock`.
  `cf d1 migrations apply --dir db/migrations` (the `db:migrate` scripts) runs
  them on D1, which records each by file name in `d1_migrations`. `init.sql`
  is the table Drizzle Kit created, recorded as applied rather than run.
- Local: `pnpm db:dev` and `pnpm db:migrate:local` once, then `pnpm dev`. D1
  state lives in `.cloudflare/state/`, apart from `db/dev.sqlite`.

## Tooling

- The owner's pnpm config enforces `minimumReleaseAge` (7 days) and
  `trustPolicy: no-downgrade`, so a newly published version may be skipped or
  rejected.

## Deploy

- Manual from the owner's machine: `pnpm run deploy` applies remote D1
  migrations, then runs `cf deploy`. There is no CI.
- Served only at `uuu.tkoyasak.dev`; see [auth.md](auth.md).
