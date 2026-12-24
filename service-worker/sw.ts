export {};

declare const self: ServiceWorkerGlobalScope;
/** `vite.config.ts` replaces these two in the finished build. */
declare const __PAGE__: string;
declare const __FILES__: Array<string>;

const CACHE = "uta:files";
/** Not a file: one line for this version and one for the version before, with the files of each. */
const VERSIONS = "/versions";
const PATIENCE = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([keepFiles(), self.skipWaiting()]));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([takeOver(), self.clients.claim()]));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) {
    return;
  }
  if (request.mode !== "navigate") {
    if (pathname.startsWith("/assets/")) {
      event.respondWith(file(request));
    }
  } else if (!pathname.startsWith("/cdn-cgi/")) {
    // Cloudflare Access ends its login under /cdn-cgi/, and a kept page there would lose the login.
    event.respondWith(page(request));
  }
});

/** File names carry a hash of their content, so a file that is already kept is the right one. */
async function keepFiles(): Promise<void> {
  const cache = await caches.open(CACHE);
  const kept = new Set((await cache.keys()).map(pathOf));
  await Promise.all(
    __FILES__.map(async (path) => {
      if (kept.has(path)) {
        return;
      }
      const response = await fetch(path);
      // The server answers with the page when a newer deploy has replaced the file.
      if (!response.ok || response.headers.get("content-type")?.startsWith("text/html")) {
        throw new Error(`${path} is not there`);
      }
      await cache.put(path, response);
    }),
  );
}

async function takeOver(): Promise<void> {
  // The version before may have dropped some of them while this one was installing.
  await keepFiles().catch(() => undefined);
  await dropOldFiles();
}

/** Keeps the files of the version before this one too: an open tab may still load them. */
async function dropOldFiles(): Promise<void> {
  const cache = await caches.open(CACHE);
  const [now = "", before = ""] = ((await (await cache.match(VERSIONS))?.text()) ?? "").split("\n");
  const mine = __FILES__.join(" ");
  const next = [mine, mine === now ? before : now];
  await cache.put(VERSIONS, new Response(next.join("\n")));
  const needed = new Set([VERSIONS, ...next.join(" ").split(" ")]);
  const old = (await cache.keys()).filter((request) => !needed.has(pathOf(request)));
  await Promise.all(old.map((request) => cache.delete(request)));
}

const pathOf = (request: Request) => new URL(request.url).pathname;

async function file(request: Request): Promise<Response> {
  // A file is the same for every request, but `Vary` would hide it from the page's own.
  return (await caches.match(request, { ignoreVary: true })) ?? fetch(request);
}

/** Asks the network only to learn whether it has something else to show, such as the login. */
async function page(request: Request): Promise<Response> {
  const tooLate = new Promise<undefined>((resolve) => {
    setTimeout(resolve, PATIENCE);
  });
  const answer = await Promise.race([fetch(request), tooLate]).catch(() => undefined);
  // Not the server's page even when it arrives: after a deploy it needs files that are not
  // on the device yet, and stays blank when the connection drops before they are.
  return answer === undefined || answer.ok || answer.status >= 500 ? keptPage() : answer;
}

const keptPage = () =>
  new Response(__PAGE__, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "frame-ancestors 'none'",
    },
  });
