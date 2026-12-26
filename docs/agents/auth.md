# Authentication

Cloudflare Access is the only login. The app has no accounts and no code for it, and the Worker
does not check the `Cf-Access-Jwt-Assertion` header. So every address that reaches the Worker
must be behind Access.

## Cloudflare Access

A self-hosted application in Access covers the whole hostname `uta.tkoyasak.dev`, with no path
left out. The login is a one-time PIN to the owner's email, and a session lasts 1 month. This
is set in the Cloudflare dashboard, and no test checks it.

When the session ends under an open page, Access answers the API with a redirect. The page then
reloads, as [ui.md](ui.md#reload-after-a-deploy) says, and the browser shows the login.

## No way around Access

`uta.tkoyasak.dev` is the only entry in `domains`, and `workersDev` and `previewUrls` are off.
Each of these would show the diary to anyone:

- another domain or route for the Worker
- `workersDev` or `previewUrls` turned on
- the application in Access removed or limited to some paths

`tests/config/entrance.test.ts` fails if the config opens another entrance.

## Other websites

Access lets the owner's browser in, also when another website made it send the request. The Worker
therefore answers only if `Sec-Fetch-Site` is `same-origin`. The browser sets this header, and a
page cannot change it. `public/_headers` forbids showing the app in a frame. Keep both.

To call the API of `vpr dev` by hand, send `sec-fetch-site: same-origin` yourself.

## Private data

- Every answer of the API has `cache-control: no-store`, also an error. Drafts are the only diary
  text that the device keeps [D1].
- Search is a `POST`, so that the searched text does not end up in a log with the URL.
- The repository is public. Never commit a copy of the diary.
