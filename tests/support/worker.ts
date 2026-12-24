import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Doc, applyUpdate, encodeSnapshot, encodeStateAsUpdate, snapshot } from "yjs";
import { bodyOf } from "../../src/entities/entries/document";
import { SyncReply, decodeBytes, encodeBytes } from "../../src/entities/entries/protocol";
import { readRequest } from "../../src/entities/entries/session";
import type { Post } from "../../src/entities/entries/session";

/** The browser test has its own, so that both can run at once. */
const PORT = process.env.TEST_BROWSER ? 5614 : 5613;
export const ORIGIN = `http://localhost:${PORT}`;
const HEADERS = { "content-type": "application/json", "sec-fetch-site": "same-origin" };

export const request = (path: string, init: RequestInit = {}) => fetch(ORIGIN + path, init);

export const post: Post = async (target, body) => {
  try {
    const response = await request(`/api/entries/${target}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: HEADERS,
    });
    return response.ok ? SyncReply.assert(await response.json()) : undefined;
  } catch {
    return undefined;
  }
};

export async function bodyOnServer(date: string): Promise<string> {
  const document = new Doc();
  const reply = await post(date, readRequest(document), false);
  if (reply?.kind !== "synced") {
    throw new Error("The Worker did not answer");
  }
  applyUpdate(document, decodeBytes(reply.update));
  return bodyOf(document).toString();
}

/** Saves an entry like a device that had none for this date. */
export async function saveOnServer(date: string, body: string): Promise<void> {
  const document = new Doc();
  bodyOf(document).insert(0, body);
  const reply = await post(
    date,
    {
      has: encodeBytes(encodeSnapshot(snapshot(document))),
      edits: { update: encodeBytes(encodeStateAsUpdate(document)), whole: true },
    },
    false,
  );
  if (reply?.kind !== "synced") {
    throw new Error("The Worker did not save");
  }
}

/** The dev server with the real Worker and Durable Object, on a diary of its own. */
export async function startWorker() {
  const state = await mkdtemp(path.join(tmpdir(), "uta-worker-test-"));
  let server = await start();
  return {
    /** Ends it in the middle of whatever it does, and starts it again on the same diary. */
    restart: async () => {
      await kill(server);
      server = await start();
    },
    stop: async () => {
      await kill(server);
      await rm(state, { recursive: true });
    },
  };

  async function start(): Promise<ChildProcess> {
    const { TEST_WORKER: _worker, TEST_BROWSER: _browser, VITEST: _vitest, ...env } = process.env;
    const child = spawn("vp", ["dev", "--port", String(PORT), "--strictPort"], {
      // A group of its own, so that the kill reaches workerd too.
      detached: true,
      stdio: "ignore",
      env: { ...env, NODE_ENV: "development", DIARY_STATE: state },
    });
    for (let tries = 0; tries < 300; tries += 1) {
      if ((await post("2026-01-01", readRequest(new Doc()), false)) !== undefined) {
        return child;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
    }
    await kill(child);
    throw new Error("The Worker did not start");
  }
}

async function kill(child: ChildProcess): Promise<void> {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  const ended = new Promise((resolve) => {
    child.once("exit", resolve);
  });
  process.kill(-child.pid, "SIGKILL");
  await ended;
}
