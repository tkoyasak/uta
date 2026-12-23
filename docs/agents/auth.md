# Authentication

There are no in-app accounts and no auth code in the Worker. Cloudflare
Access is the only protection, so every URL that reaches the Worker must be
behind it.

## Cloudflare Access

- A Cloudflare Access self-hosted application covers the whole hostname
  `uta.tkoyasak.dev` (no path restriction).
- Login: One-time PIN to the owner's email. Session duration: 1 month.
- The Worker trusts every request it receives and does not check the
  `Cf-Access-Jwt-Assertion` header.

## No way around Access

`cloudflare.config.ts` turns off `workersDev` and `previewUrls`, so the Worker
answers only on its Custom Domain. `domains` holds exactly one entry,
`uta.tkoyasak.dev`.

Adding a route or domain, turning on `workersDev` or preview URLs, or
removing the Access application exposes the diary without login.
`tests/entrance.test.ts` pins the config side. Access itself lives in the
Cloudflare dashboard and is not checked by any test.

## Other websites

Access lets the owner's browser in even when another website made it send the request.
The Worker therefore answers only requests that the browser marks as `same-origin` in
`Sec-Fetch-Site`, and `public/_headers` forbids showing the app in a frame.

## Local

`vpr dev` and `vpr preview` run without Access and serve everything.
