import { once } from "node:events";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import path from "node:path";

const BUILD = path.resolve(
  import.meta.dirname,
  "../../.cloudflare/output/v1/workers/default/assets",
);
const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
};

export type Files = Map<string, { type: string; body: Buffer }>;

/** The files that `vp build` left. */
export async function builtFiles(): Promise<Files> {
  const names = await readdir(BUILD, { recursive: true });
  const files = names.flatMap((name) => {
    const type = TYPES[path.extname(name)];
    return type === undefined ? [] : [{ name, type }];
  });
  return new Map(
    await Promise.all(
      files.map(
        async ({ name, type }) =>
          [`/${name}`, { type, body: await readFile(path.join(BUILD, name)) }] as const,
      ),
    ),
  );
}

/** The same app as another build would leave it: other file names and a mark on the page. */
export function anotherVersion(files: Files, number = 2): Files {
  // Only the names, because the files also refer to each other by relative paths.
  const names = [...files.keys()].flatMap((name) =>
    name.startsWith("/assets/") ? [path.parse(name).name] : [],
  );
  const renamed = (text: string) =>
    names
      .reduce((result, name) => result.replaceAll(name, `${name}-${number}`), text)
      // Not the title, which the app changes, and no quotes: the page is also inside a string in sw.js.
      .replaceAll("<html ", `<html data-version=${number} `);
  return new Map(
    [...files].map(([name, { type, body }]) => [
      renamed(name),
      { type, body: type === "application/wasm" ? body : Buffer.from(renamed(body.toString())) },
    ]),
  );
}

type Answer = (response: ServerResponse) => void;

/** Serves a build like Cloudflare's asset layer, and can fail like a bad connection. */
export async function startHost(first: Files) {
  let files = first;
  let failure: Answer | undefined;
  const special = new Map<string, Answer>();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const answer = failure ?? special.get(pathname);
    if (answer !== undefined) {
      answer(response);
    } else if (pathname.startsWith("/api/")) {
      response.writeHead(503).end();
    } else {
      const file = files.get(pathname) ?? files.get("/index.html");
      // Vary, as Vite's preview server sends it: a kept file must be found all the same.
      response.writeHead(200, { "content-type": file?.type, vary: "Origin" }).end(file?.body);
    }
  });
  server.listen(0, "localhost");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The host has no port");
  }
  return {
    origin: `http://localhost:${address.port}`,
    deploy: (next: Files) => {
      files = next;
    },
    /** Every request fails like this until `recover`. */
    fail: (answer: Answer) => {
      failure = answer;
    },
    recover: () => {
      failure = undefined;
    },
    /** Answers one path in its own way. */
    at: (pathname: string, answer: Answer) => {
      special.set(pathname, answer);
    },
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export const cut: Answer = (response) => response.destroy();
/** Takes the request and never answers. */
export const hang: Answer = () => undefined;
