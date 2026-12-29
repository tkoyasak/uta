# Uta

A diary web app for one person. It opens on today's entry, saves while you write, and finds earlier entries by date or by a search. It runs on a Cloudflare Worker with a D1 database, behind Cloudflare Access.

## Run it

You need [Vite+](https://viteplus.dev/guide), and Google Chrome for the browser tests.

```sh
vp install
vpr dev
```

The packages come from `npm.flatt.tech`, so the install fails on a network that blocks it. The local app has no login and keeps its entries in `.cloudflare/state/`.

```sh
vpr check
vpr test
vpr test:browser
```

## More

- [Requirements](docs/requirements.md): what the app is for, and what it leaves out.
- [Deploy](docs/deploy.md): how the owner deploys it, rolls it back, and copies the diary.
