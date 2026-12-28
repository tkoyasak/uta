import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";

configureServerFunctionsServer({
  // Not the default: it checks only the origin of a POST, and lets other websites run the reads.
  csrf: { protectDeclaredReads: true },
  // Not the default of 1 MiB: a line break counts twice in JSON, and `replaces` counts too, so a
  // text within `MAX_BODY_BYTES` could be refused.
  bodySizeLimit: Infinity,
});
