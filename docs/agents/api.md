# API

How `src/api/` is written. The page takes the API's types through `hc`, so these rules are mostly
about keeping those types exact. `lint/uta.ts` checks the first two; the type check and
`tests/worker/` check the rest. The reasons for what was left out are in
[decisions.md](decisions.md#api).

## Files

- `src/api/app.ts` holds the routes, chained on one `Hono`, so that `Api` keeps every route. A route
  added in a separate statement would be missing from the type.
- `src/api/index.ts` only builds the app with the real clock. It is the Worker's entry and the
  place that `src/web/entries/api.ts` takes `Api` from.
- `src/api/entries.ts` holds all the SQL. It knows nothing of HTTP. Select the columns that the
  answer needs, never `*`.

## Rules

- **The status is a number.** Every `c.json()` and `c.text()` names its status as a literal,
  such as `c.json(body, 409)`, so that `hc` gives each status its own type. A success is 200, never
  201 or 204. Don't use `c.status()`. (`uta/status-in-response`)
- **One clock.** `buildApp({ now })` is given the clock, and `index.ts` is the only place in
  `src/api/` that reads it. A handler calls `now()`, and a function that needs the time takes it as
  an argument. Tests pass their own `now`, to fix the day. (`uta/no-clock`)
- **Every route is behind the guard.** `guard` refuses a request from another website with 403,
  and keeps every answer out of the browser's cache ([auth.md](auth.md)). Register routes after
  `.use(guard)`. `tests/worker/api.test.ts` calls every route from elsewhere, and fails when a new
  route is not in that call.
- **Input has limits.** Each field of a request has a schema with a bound, such as the length of
  the searched text. A bound that the page can reach in normal use is not in the schema, because
  the page takes a 400 for a new version and reloads. It is checked in the handler and answered
  with a status of its own, and the page checks it too before it sends: a body over
  `MAX_BODY_BYTES` of `src/lib/body.ts` is answered with 413, and the page keeps it in the draft and
  says that it is too long.
- **An expected failure is returned, not thrown.** A function in `entries.ts` that can fail in an
  expected way returns a union that says which way it went, as `saveEntry` returns `Saving`. The
  handler turns it into a status. What should never happen, like a failing database, is thrown, and
  Hono answers 500.
- **A status with one cause needs no code.** 409 means that a save was refused, 413 that the body
  is too long, and 422 that the date is later than today. The page tells them apart by the status. Once one status has a second
  expected cause, give every failure under it a code, as `{ error: { code } }`, and consider a
  `Result` type for the functions that return them.
- **Keep the answers as they are.** A tab that has not reloaded since a deploy still reads them,
  and it notices a new version only on 400, 404 or 405 ([ui.md](ui.md#reload-after-a-deploy)). A
  409 or a 200 in another shape would reach `src/web/entries/` unnoticed. If an answer must change,
  the page has to read the old and the new shape until no tab is left on the old version.

## Tests

`tests/worker/api.test.ts` calls the API with `testClient` from `hono/testing`, through the same
types as the page. A route that leaves `Api`, or an answer that changes shape, fails the type
check. Requests that the types would not allow, such as a body without `body`, go through `call`,
which uses the Worker's own entry.
