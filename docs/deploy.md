# Deploy

There is no CI, so each step is run by hand. The commands to roll back, copy and restore have never been run.

`<id>` is the id of the D1 database, as in `cloudflare.config.ts`.

## Set in the dashboard

- **Access.** The application has the Worker `uta` itself as its destination, not a hostname, and so
  [covers every domain of it](https://developers.cloudflare.com/workers/configuration/cloudflare-access/). Its
  policy lets in the members of the account, for 1 week. It goes away with the Worker: a new Worker needs Access
  before it holds a diary.
- **Rocket Loader is off** for `tkoyasak.dev`. It rewrites script tags, and no test runs with that.
- **The database runs in Osaka.** To create one again, leave out `--primary-location-hint`: with `apac` it ran
  in Singapore. Without a hint, some ran in Tokyo. `vpx cf d1 query <id> --sql "SELECT 1"` says where, as
  `served_by_colo`. If that is not `KIX`, delete the new database while it is empty, and try again.

## Deploy

Run `vpr check`, `vpr test`, `vpr test:browser` and `vpx cf deploy --dry-run`. If there is a new migration, apply
it first. The running version must still work with it.

```sh
vpx cf d1 migrations list <id>
vpx cf d1 migrations apply <id>
```

Then:

```sh
vpr deploy
```

Without a login, `/`, a file under `/assets/` and `/_serverFn/data/loadText` must all redirect to the login.

## On the devices

In Safari on the iPhone and on the Mac:

- Today can be typed in at once on the Mac, and after one tap on the iPhone.
- Japanese stays as converted while you type for a minute with pauses in a conversion, and after a reload.
- The date and the search stay in sight above the iPhone's keyboard.
- The search opens with the keyboard and finds one Japanese character. The calendar marks the open date.
- "Format entry" on the iPhone and Cmd-S on the Mac format the text, and undo takes it back.
- After 30 seconds in airplane mode, a message says that the text is not saved. It goes away with the connection
  back.
- Text typed just before switching to another app on the iPhone shows on the Mac. Text typed just before closing
  the tab on the Mac shows on the iPhone.
- Type into one date on the iPhone in airplane mode and on the Mac. With the connection back, the iPhone asks which
  text to keep.

## Roll back

```sh
vpx cf workers deployments list --worker uta
vpx cf workers deployments create --worker uta --strategy percentage \
  --versions '[{"version_id":"<version>","percentage":100}]'
```

This [changes neither the database nor the devices](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

There is no way back to a version from before 2026-12-31. It uses an older database, also named `uta`, that was
deleted on that day.

## Copy the diary

Keep the file outside the repository, which is public.

```sh
vpx cf d1 query <id> --sql "SELECT date, body FROM entries WHERE body <> '' ORDER BY date" > ~/uta.json
```

One answer holds at most [50 MB](https://developers.cloudflare.com/d1/platform/limits/). For more, ask for a few
years at a time with `date BETWEEN`.

## Restore an earlier state

[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) puts the whole database back to a moment
in the last 7 days. It overwrites all entries, also those written since.

1. Copy the diary, and close the app on every device.
2. Note the bookmark of the current state. To undo the restore, pass it as `--bookmark` in place of `--timestamp`.

   ```sh
   vpx cf d1 time-travel get-bookmark <id>
   ```

3. Restore. Give the time with its time zone.

   ```sh
   vpx cf d1 time-travel restore <id> --timestamp 2026-12-20T09:00:00+09:00
   ```
