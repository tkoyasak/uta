import { hydrate } from "@solidjs/web";
import { configureServerFunctionsClient } from "@solidjs/web/server-functions/client";
import { hydrateStart, StartClient } from "@tanstack/solid-start/client";
import { send } from "./calls/transport";

// Not a `fetch` for each call: the release candidate drops it.
configureServerFunctionsClient({ fetch: send });

void hydrateStart().then((router) => {
  hydrate(() => <StartClient router={router} />, document);
});
