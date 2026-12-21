# Authentication

There are no in-app accounts and no auth code in the Worker. Cloudflare
Access is the only protection, so every URL that reaches the Worker must be
behind it.

## Cloudflare Access

- A Cloudflare Access self-hosted application covers the whole hostname
  `uta.tkoyasak.dev` (no path restriction).
- Access also protects the Worker's `*.workers.dev` URL.
- Login: One-time PIN to the owner's email. Session duration: 1 month (the
  iPhone home-screen app keeps cookies separate from Safari, so short sessions
  mean frequent logins).
- The Worker trusts every request it receives and does not check the
  `Cf-Access-Jwt-Assertion` header.

## No way around Access

`worker` in `cloudflare.config.ts` leaves `workersDev` and `previewUrls` at
their defaults (`true` and `false`), so the Worker answers on the Custom Domain
and on `*.workers.dev`, both behind Access. `domains` holds exactly one Custom
Domain, `uta.tkoyasak.dev`, and there are no routes.

Adding a route or domain, turning on preview URLs, or removing either Access
protection exposes the diary without login. `tests/entrance.test.ts` pins the
config side; Access itself lives in the Cloudflare dashboard and is not checked
by any test.

## A session that lapses in an open tab

A tab opened before the session lapsed keeps running from the service
worker's cache. Its requests then meet Access instead of the Worker, and the
entry page shows "Log in again" (see [ui.md](ui.md)).

## Local

`vpr dev` and `vpr preview` run without Access and serve everything.

## Deploying behind Access

`cf deploy` makes no request to the hostname, so Access does not get in its
way. No service token exists: it would be a long-lived way into the diary that
skips login. To reach the deployed app from a script, use the owner's own
Access login (cf manages `cloudflared` itself):

```sh
vpx cf access curl https://uta.tkoyasak.dev/
```
