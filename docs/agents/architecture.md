# Architecture

One static page and one Worker with one D1 table. The device owns the text while the user
edits it. The server only decides whether a save may replace what it holds. This page records
what the code and the config files don't say.

## Layout

`src/web/` is the page, `src/api/` is the server, and `src/lib/` holds small helpers that more than
one place uses, such as the date rules. In `src/web/`, `App.tsx` and the files beside it compose the
page out of these parts:

- `src/web/entries/` is saving on the device: one open date (`entry.ts`), the drafts (`draft.ts`),
  the drafts of other dates (`leftovers.ts`), what counts as saved (`saved.ts`) and the requests
  (`api.ts`). It knows neither Solid nor CodeMirror. `entry.ts` and `leftovers.ts` get the network,
  the storage, the locks and the time as arguments (`deps.ts`), so that tests can lose replies and
  end tabs. `keep-asking.ts` is the one way to wait for anything else: a file, the marked days or a
  search.
- `src/web/session/` follows the address and the life of the page: which entry is open, when it
  saves and refreshes, and when the page reloads. `view.ts` gives this to Solid as signals.
- `src/web/features/{editor,conflict,calendar,palette}/` hold one feature each.

`mayImport` in `vite.config.ts` lets the linter enforce who may import whom:

- `src/lib/` imports nothing outside itself. `src/api/` imports from `src/lib/` only.
- A feature imports from `src/web/entries/` and `src/lib/`, never from another feature. What two
  features need moves to `src/web/entries/` or `src/lib/`, or a file at the top of `src/web/` passes
  it in.
- `src/web/entries/api.ts` takes the API's type from `src/api/app.ts`. Keep it `import type`, or
  the Worker's code ends up in the page.

In `src/api/`, `app.ts` holds the routes and is the Worker's entry, and all SQL is in `entries.ts`.
To change the table, add a file to `migrations/`. Never change one that was applied.
`tests/support/world.ts` reads the first migration by its name, so add the new one there too.

Class names are global. Each one starts with the name of its part, such as `calendar-day`. The
colors are custom properties in `src/web/global.css`, for light and dark mode.

## Serving

- Cloudflare answers everything outside `/api/` from the built files, and with `index.html` when
  there is no such file. The Worker runs only for `/api/`.
- A missing file in `/assets/` is therefore answered with HTML and status 200, not with 404. Give
  these files no cache lifetime, although their names hold a hash: a device that asks for a file
  which the running version lacks, as after a rollback, would keep HTML in place of its JavaScript.
- A tab that has not reloaded since a deploy still reads the API's answers, and notices a new version
  only on 400, 404 or 405. Add to an answer, but never take away or rename what it holds.
- The script in `index.html` asks for the entry before the JavaScript has loaded, and `loadEntry`
  takes that answer once. If you add a Content-Security-Policy with `script-src`, it has to
  allow this script.
- The calendar and the palette load after the editor. The formatter loads on its first use.
- What the page asks for besides the entries goes through `keepAsking`, which tries again after a
  failure and after 10 seconds without an answer. Don't write another retry. Add what is new to the
  list in `tests/browser/waiting.test.ts`, which lets each request fail. It also fails itself when
  the build has a part that is not in the list.
- Module preloading is off in `vite.config.ts`, because WebKit remembers a preload that failed.

## Local development

- `vpr dev` applies the migrations to a local D1 database in `.cloudflare/state/` and starts the
  app without Cloudflare Access. To start with an empty diary, delete that folder. The local
  database belongs to the database id in the config, so a new id also starts empty.
- `vpr preview` serves the last build. It neither builds nor migrates.
- `cf workers types` writes `.cloudflare/types/`, which the type check needs. It runs with
  `vp install`, so run that first on a fresh checkout.
- The check for staged files in `vite.config.ts` is a git hook. jj does not run git hooks, so run
  `vpr check` yourself before you commit with jj.

## Tests

- `vpr test` runs the projects `unit` in Node and `worker` in the Workers runtime.
  `tests/worker/` calls the real API with a local D1 database.
- `vpr test:browser` builds the app and drives an installed Google Chrome, without a window. It
  takes about a minute. Each file starts its own server with its own empty diary, so it can run
  beside `vpr dev`. Japanese input is simulated through Chrome's debugging protocol. No test runs
  in Safari.
- To run one file or folder, use `vp test run --project unit tests/entries`. For the browser,
  build first.
- [saving.md](saving.md#what-the-property-test-covers) explains the property test.
- **Keep one copy of Vitest.** `@cloudflare/vitest-plugin` works under `vp test` only then. With
  two copies it fails with "failed to find the current suite". The `overrides` in
  `pnpm-workspace.yaml` keep it at one. When you update `vite-plus`, set `vitest` to the version
  that the new `vite-plus` depends on.
- `vitest.config.ts` is apart from `vite.config.ts` because the app's plugins must not load for
  the tests.

## The formatter

`bmd-wasm` formats Markdown in WebAssembly. It is the owner's package and is only on the
[releases of blood-playground](https://github.com/tkoyasak/blood-playground/releases), not on npm.
To update it, put the address of the newer release into the catalog in `pnpm-workspace.yaml` and run
`vp install`.
