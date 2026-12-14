# Overview

uta is a personal diary web app. It has exactly one user, the repo owner, who
writes from a Mac browser and from an iPhone (home-screen web app). It is a
learning/hobby project: choosing and exploring the stack is part of the point.

## First version (in scope)

- Write and save the entry for a day ([content-model.md](content-model.md)).
- Open and edit past entries.
- Pick a day from a calendar popup that marks days with entries ([ui.md](ui.md)).
- Home-screen install on iPhone (web app manifest + icons).

## Out of scope for the first version

- Search, export, Markdown rendering, edit history.
- Images (planned later, stored in R2).
- Offline use and sync: the app is online-only; the server is the single
  source of truth.
- Future-dated entries.
- In-app accounts: authentication is Cloudflare Access ([auth.md](auth.md)).
