import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";

// Not the default of 1 MiB: a line break counts twice in JSON, and `replaces` counts too, so a text
// within `MAX_BODY_BYTES` could be refused.
configureServerFunctionsServer({ bodySizeLimit: Infinity });
