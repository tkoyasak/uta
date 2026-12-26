# Deploy

Nothing here runs by itself, and there is no CI. The owner takes or approves every step that writes
to the Cloudflare account. Checked on 2026-12-26 with `cf` 1.2.0: the commands exist, and the
builds below pass `cf deploy --dry-run`. No command was run against the account.

In the commands, `<id>` is the id of the D1 database.

## First deploy

The app that runs now keeps its diary in the Durable Object class `Diary`. The new app does not
have this class. **By Cloudflare's docs, deploying it as it is fails** with
[`orphaned_provisioned_namespace`](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/#error-reference)
when a class with data is neither in the code nor in the config. Only an entry with
`state: "deleted"` deletes the class, and it does so at once and for good. So the first deploy keeps
an empty class, and a later one deletes it.

1. Create the database. The answer holds its `uuid`.

   ```sh
   vpx cf d1 create --name uta
   ```

2. Put this id in place of `00000000-0000-4000-8000-000000000000`. It stands in
   `cloudflare.config.ts` and in the script `migrate:local` in `package.json`.

3. Keep the old diary. Add the class to `worker/index.ts`:

   ```ts
   import { DurableObject } from "cloudflare:workers";

   /** Holds the diary of the app before this one until the owner has it deleted. */
   export class Diary extends DurableObject {}
   ```

   Declare it under `worker` in `cloudflare.config.ts`, and import `exports` from `cf/config`:

   ```ts
   exports: { Diary: exports.durableObject({ storage: "sqlite" }) },
   ```

   `tests/config/entrance.test.ts` loads the config in Node, which has no `cloudflare:workers`. Add
   this to it, and import `vi` from `vite-plus/test`:

   ```ts
   vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
   ```

4. Run `vpr check`, `vpr test`, `vpr test:browser` and `vpx cf deploy --dry-run`. Then commit.

5. Open the app that runs now on each device, with a connection, so that it sends its unsent text and
   clears it. The new app neither reads nor deletes what the old one left on a device.

6. Create the table. The first command lists what the second one will apply.

   ```sh
   vpx cf d1 migrations list <id>
   vpx cf d1 migrations apply <id>
   ```

7. Deploy. This replaces the app that runs now.

   ```sh
   vpr deploy
   ```

## Check on the devices

In a private window, `https://uta.tkoyasak.dev` must ask for the login. Then, on the iPhone in Safari
and on the Mac:

- The new app opens. A device can show the old app first, and then loads the new one by itself.
- Today can be typed in at once on the Mac, and after one tap on the iPhone.
- Japanese text stays as converted while you type for a minute, with pauses in the middle of a
  conversion. It is there after a reload.
- The date and the search stay in sight above the iPhone's keyboard.
- The search opens with the keyboard and finds one Japanese character. The calendar marks today.
- "Format entry" on the iPhone and Cmd-S on the Mac format the text, and undo takes it back.
- After 30 seconds in airplane mode, a message says that the text is not saved. With the connection
  back, the message goes away.
- Text typed just before switching to another app on the iPhone shows on the Mac.
- With the same date open on both devices, type on one and then on the other. The second one asks
  which text to keep.

## Delete the old diary

Do this only after the owner has said again that the old diary can go. It cannot be undone, and
after it no rollback to the old app is possible.

1. If the owner wants a copy, download it first:

   ```sh
   vpx cf durable-objects export --worker uta --class Diary --name owner -o ~/uta-old.sqlite
   ```

2. Remove the class `Diary`, its import and the `vi.mock` line. In `cloudflare.config.ts`, change the
   entry to `exports: { Diary: exports.durableObject({ state: "deleted" }) }`.

3. Run `vpr check` and `vpr test`, and then `vpr deploy`. The output must name `Diary` as deleted.

4. Remove the entry from the config. Then delete this section and "First deploy" from this page.

## Later deploys

`vpr deploy` does not touch the database. Apply a new migration before you deploy the code that
needs it, and write it so that the running version still works with it.

## Roll back

Find the version that ran before, and send all requests to it:

```sh
vpx cf workers deployments list --worker uta
vpx cf workers deployments create --worker uta --strategy percentage \
  --versions '[{"version_id":"<version>","percentage":100}]'
```

[A rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) changes
neither the database nor the devices. Cloudflare refuses one that crosses the deletion of a
class. An open page can miss its files after it, and then reloads by itself.

## Download a copy of the diary

`cf` has [no export for D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/)
yet, but it can read the whole table into a JSON file. Keep the file outside the repository, which
is public.

```sh
vpx cf d1 query <id> --sql "SELECT date, body FROM entries WHERE body <> '' ORDER BY date" > ~/uta.json
```

One answer can hold [50 MB](https://developers.cloudflare.com/d1/platform/limits/). For more, ask for
a few years at a time with `date BETWEEN`. Wrangler has `wrangler d1 export`, which writes an SQL
file without this limit.

## Restore an earlier state

[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) puts the whole database back
to a moment in the last 7 days (free plan). It overwrites all entries, also those written since.

1. Download a copy of the diary, as above.
2. Close the app on every device.
3. Note the current state. With this bookmark you can undo the restore.

   ```sh
   vpx cf d1 time-travel get-bookmark <id>
   ```

4. Restore. Give the time with its time zone.

   ```sh
   vpx cf d1 time-travel restore <id> --timestamp 2026-12-20T09:00:00+09:00
   ```

To undo it, run the same command with `--bookmark` and the bookmark from step 3.

## Not verified

- That the first deploy without the class fails is what Cloudflare's docs say. It was not tried.
- That Cloudflare accepts the rollback from the new app to the old one. The docs refuse it only
  after a change to a class, and the first deploy changes none.
- The form of the JSON that `cf d1 query` prints for the real database.
- That the live site answers a missing file in `/assets/` with `index.html`, as `vpr preview` does.
- How an open page behaves when its login at Access ends. From the code, saves should fail and the
  draft should stay until the page is loaded again.
