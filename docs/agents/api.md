# API

How `src/api/` is written. The page takes the API's types through `hc`, so these rules are mostly
about keeping those types exact. `lint/uta.ts` checks the first two; the type check and
`tests/worker/` check the rest. The reasons for what was left out are in
[decisions.md](decisions.md#api).

## Files

- `src/api/app.ts` holds the routes, chained on one `Hono`, so that `Api` keeps every route. A route
  added in a separate statement would be missing from the type.
- `src/api/index.ts` only puts the real clock in front of `app`. It is the Worker's entry and the
  place that `src/web/entries/api.ts` takes `Api` from.
- `src/api/entries.ts` holds all the SQL. It knows nothing of HTTP. Select the columns that the
  answer needs, never `*`.

## Rules

- **The status is a number.** Every answer of a context, from `c.json()`, `c.text()`, `c.body()` or
  another, names its status as a literal, such as `c.json(body, 409)`, so that `hc` gives each
  status its own type. A success is 200, never 201 or 204. Don't use `c.status()` or a
  `new Response()`. (`uta/status-in-response`)
- **One clock.** The middleware `clock` is given the clock and gives the handlers `c.var.today()`.
  `index.ts` is the only place in `src/api/` that reads the real one, and tests put their own in
  front of `app`, to fix the day. A function that needs the time takes it as an argument, in
  `src/lib/` too. (`uta/no-clock`) The types don't notice if `clock` is missing in front of `app`,
  but a test of the Worker's own entry does.
- **What handlers share comes through `c.var`.** A middleware made with `defineMiddleware` sets it,
  and the `Hono` names its type. Don't wrap the routes in a function to pass something in.
- **Every route is behind the middleware.** `ownPageOnly` refuses a request from another website
  with 403, and `noStore` keeps every answer out of the browser's cache ([auth.md](auth.md)).
  Register routes after `.use(noStore, ownPageOnly)`. `tests/worker/api.test.ts` calls every route in `app.routes` from elsewhere, so a
  new route is tested without being named there.
- **A limit that D1 would break comes first.** D1 stores at most 2 MB in a string or a row, so a
  body over `MAX_BODY_BYTES` of `src/api/entries.ts` is answered with 413 before it reaches the
  database, where it would be a 500. Check such a limit in the handler, not in the schema: the page
  takes a 400 for a new version and reloads ([ui.md](ui.md#reload-after-a-deploy)). Other input is
  bounded only where its size matters: the searched text is, and `replaces` and the range of
  `/dates` are not, as [decisions.md](decisions.md#known-limits) explains.
- **An expected failure is returned, not thrown.** A function in `entries.ts` that can fail in an
  expected way returns a union that says which way it went, as `saveEntry` returns `SaveOutcome`. The
  handler turns it into a status. What should never happen, like a failing database or an answer
  of D1 that lacks a row, is thrown, and Hono answers 500.
- **Keep the answers as they are.** A tab that has not reloaded since a deploy still reads them,
  and it notices a new version only on 400, 404 or 405 ([ui.md](ui.md#reload-after-a-deploy)). A
  409 or a 200 in another shape would reach `src/web/entries/` unnoticed. Add to an answer, never
  take away or rename what it holds.
- **A status with one cause needs no code.** 409 means that a save was refused, 413 that the body
  is too long, and 422 that the date is later than today. The page tells them apart by the status.
  Once a status has a second expected cause, add a `code` to its answer beside what the answer
  already holds, such as `{ ...refusal, code }` for a 409, so that a tab of the older version reads
  it as before.

## Tests

`tests/worker/api.test.ts` calls the API with `testClient` from `hono/testing`, through the same
types as the page. A route that leaves `Api`, or an answer that changes shape, fails the type
check. Requests that the types would not allow, such as a body without `body`, go through `call`,
which uses the Worker's own entry.
