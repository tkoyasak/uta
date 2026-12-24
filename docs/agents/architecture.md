# Architecture

`package.json`, `vite.config.ts` and `cloudflare.config.ts` show the stack and its
versions. This doc records what they don't explain.

## Code layout

The code runs in three places: `src/` on the page, `worker/` on the server and
`service-worker/` in the browser's background. They share code only through `shared/`,
which holds the messages between the page and the Worker (`protocol.ts`), the Yjs document
of an entry (`document.ts`) and the date rules (`date.ts`). It imports from none of the
others. The `uta/layers` lint rule (`lint/layers.ts`) enforces these borders and the layers
of `src/`.

`src/` has four layers. A module imports from its own slice or from a lower
layer, never from a sibling slice or a higher layer.

1. `src/routes/` and the files at the top of `src/`: route definitions and the
   pages that compose features.
2. `src/features/<name>/`: one slice per user-facing feature.
3. `src/entries/`: the device's half of saving and finding entries.
4. `src/libraries/` and `src/styles/`: code shared by every
   layer.

Code that one feature uses stays in that feature. Move it down a layer when a
second feature needs it.

`worker/` is the server: `worker/index.ts` answers the HTTP API with
Hono and `worker/diary.ts` is the Durable Object that holds the whole diary, with its
tables, history rules and search next to it.

In `src/entries/`, `session.ts` is one date in one tab, `outbox.ts` is all unsent text
that a tab can send, `autosave.ts` decides when it sends, and `device.ts` is the browser's
storage, locks and `fetch`. The first three use the browser only through the interfaces
that `device.ts` implements, so the tests can lose replies and end tabs. `saving.ts` puts
the four together for the running app. `finding.ts` asks the Worker for the marked days and
the search matches.

Inside a slice, decisions are pure functions that take what they read as
arguments, such as `today` or `now`. Tests in `tests/` run in Node, where
`tests/cloudflare-workers.ts` stands in for the `cloudflare:workers` module.

`tests/entries/saving.property.test.ts` runs random edits, crashes and lost replies on
three devices against the real Durable Object class on Node's SQLite. `RUNS=3000` runs
it for longer. `vpr test:worker` runs the same steps against the real local Worker, and
kills it during saves. It takes about a minute and is not part of `vpr test`.

`vpr test:browser` drives headless Chromium through typing, conversion, lost connections
and several tabs. It first makes a build, because `tests/offline.browser.ts` opens that
build without a connection. It uses the browser that `playwright-core` finds in its cache. Don't
run it together with `vpr test:worker` or `vpr dev`: a second dev server does not start.

The page is a client-only SPA. The device runs the routes in `src/routes/`
(TanStack Router), their redirects and their loaders.

## Serving

`index.html` is the only page. Cloudflare's asset layer answers every request
outside `/api` itself, and returns `index.html` for any path that is not a file,
so opening a page never runs the Worker. `assets` in `cloudflare.config.ts` says
so, and `tests/entrance.test.ts` pins it.

`service-worker/sw.ts` opens the app without a connection. A build step in
`vite.config.ts` writes the page and the list of files into it, so that one version
always belongs together. It keeps only the app's own files, never an answer of `/api`.

- It asks the network for the page and waits up to 3 seconds, so that a redirect to
  Cloudflare Access gets through. It leaves paths under `/cdn-cgi/` alone, where that login
  ends. In every other case it shows the page it keeps.
- So a deploy shows up the second time the app is opened. The first time fetches it in the
  background. The server's own page would stay blank if the connection dropped before its
  files arrived.
- The files of the version before stay, because an open tab may still load them.
- It exists only in a build: `vpr dev` runs without it.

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

## Tooling

- `pnpm-workspace.yaml` sets `minimumReleaseAge` (7 days), and the owner's
  pnpm config sets `trustPolicy: no-downgrade`, so a newly published version
  may be skipped or rejected.
- `cf workers types` writes `.cloudflare/types/`, which `tsconfig.json` includes. It
  runs with `vp install`, so run that before `vp check` on a fresh checkout. The dev
  server and the build refresh it.
- `vpr dev` keeps the local Durable Object in `.cloudflare/state/`, so deleting that
  folder also deletes the local entries.

## Deploy

- Manual from the owner's machine: `vpr deploy` builds and uploads with `cf`. There
  is no CI.
- Served only at `uta.tkoyasak.dev`; see [auth.md](auth.md).
- The diary is the `Diary` object named `owner`. The object named `diary` holds only
  text from trying the first deploy.
- Download the whole diary as a SQLite file:
  `vpx cf durable-objects export --worker uta --class Diary --name owner -o uta.sqlite`.
  `.gitignore` keeps `*.sqlite` out of the repository, which is public.
