# Authentication

Cloudflare Access is the only login. The app has no accounts and no code for it, and the Worker
does not check the `Cf-Access-Jwt-Assertion` header. So every address that reaches the Worker
must be behind Access.

## Cloudflare Access

The application in Access has the Worker `uta` itself as its destination, not a hostname. By
[Cloudflare's docs](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) it
then covers every domain of the Worker. Its policy lets in the members of the Cloudflare account, and
a session lasts 1 week. This is set in the Cloudflare dashboard, and no test checks it. Deleting the
Worker takes this protection with it: a new Worker needs Access before it holds a diary.

When the session ends under an open page, Access answers the API with a redirect. The page then
reloads, as [ui.md](ui.md#reload-after-a-deploy) says, and the browser shows the login.

## No way around Access

`uta.tkoyasak.dev` is the only entry in `domains`, and `workersDev` and `previewUrls` are off.
Keep it so, because the diary would be open to anyone if the application in Access were removed, or
tied to a hostname again while the Worker had another address.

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
