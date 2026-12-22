# Authentication

There are no in-app accounts and no auth code in the Worker. Cloudflare
Access is the only protection, so every URL that reaches the Worker must be
behind it.

## Cloudflare Access

- A Cloudflare Access self-hosted application covers the whole hostname
  `uta.tkoyasak.dev` (no path restriction).
- Login: One-time PIN to the owner's email. Session duration: 1 month (the
  iPhone home-screen app keeps cookies separate from Safari, so short sessions
  mean frequent logins).
- The Worker trusts every request it receives and does not check the
  `Cf-Access-Jwt-Assertion` header.

## No way around Access

`cloudflare` in `void.config.ts` turns off `workers_dev` and `preview_urls`, so
the Worker answers only on its Custom Domain. `routes` holds exactly one entry,
the Custom Domain `uta.tkoyasak.dev`.

Adding a route or domain, turning on `workers_dev` or preview URLs, or
removing the Access application exposes the diary without login.
`tests/entrance.test.ts` pins the config side. Access itself lives in the
Cloudflare dashboard and is not checked by any test.

## Local

`vpr dev` and `vpr preview` run without Access and serve everything.

## Deploying behind Access

`void deploy` checks that the new version starts by requesting
`/__void/ready` on the Custom Domain, so the check has to pass Access. No
service token exists: it would be a long-lived way into the diary that skips
login. Give the check the owner's own short-lived Access session instead
(Void docs, `integrations/cloudflare.md`):

```sh
export CF_ACCESS_TOKEN="$(cloudflared access token --app=https://uta.tkoyasak.dev)"
export CF_ACCESS_READINESS_ORIGIN="https://uta.tkoyasak.dev"
vpr deploy
```

`cloudflared` is not pinned in `mise.toml`, so install it yourself. Void sends
the token only to that origin and does not save it. The first deploy has not happened yet, so this path is
unproven.
