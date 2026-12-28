/// <reference types="@solidjs/vite-plugin/virtual-modules" />
import { handleRequest } from "virtual:solid-ssr-handler";

// For the build, which draws the page's shell with it.
export { handleRequest };

export default {
  fetch(request, env) {
    const asked = new Request(request);
    // Not left there: Solid would refuse every save of a tab from an earlier build, also when no
    // function has changed since.
    asked.headers.delete("x-server-function-build");
    // Not `cloudflare:workers` in the functions: the build runs this file in Node, which cannot load
    // it.
    return handleRequest(asked, { event: { env } });
  },
} satisfies ExportedHandler<Env>;
