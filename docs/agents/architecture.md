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

- Drizzle 1.0 RC on D1. `drizzle-kit generate` writes the v1 layout, one
  folder per migration (`db/migrations/<name>/migration.sql`), and
  `cf d1 migrations apply` reads it through `--dir`/`--pattern` (the
  `db:migrate` scripts).
- Local: `pnpm db:migrate:local` once, then `pnpm dev`. State lives in
  `.cloudflare/state/`.

## Tooling

- The owner's pnpm config enforces `minimumReleaseAge` (7 days) and
  `trustPolicy: no-downgrade`, so a newly published version may be skipped or
  rejected.

## Deploy

- Manual from the owner's machine: `pnpm run deploy` applies remote D1
  migrations, then runs `cf deploy`. There is no CI.
- Served only at `uuu.tkoyasak.dev`; see [auth.md](auth.md).
