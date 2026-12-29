import { createSignal } from "solid-js";
import { asking } from "../calls/ask";
import type { LoadedEntry } from "../diary/types";
import type { Device } from "../writing/device";
import { loadEntry } from "../writing/load";

// Not left to the route's `errorComponent`: each retry would take its message away again.
export function createLoading(device: Device) {
  const [failing, setFailing] = createSignal(false);

  async function load(target: string, signal: AbortSignal): Promise<LoadedEntry> {
    try {
      for await (const entry of asking((attempt) => loadEntry(target, device, attempt), signal)) {
        setFailing(entry === undefined);
        if (entry !== undefined) {
          return entry;
        }
      }
    } catch (error) {
      setFailing(false);
      throw error;
    }
    throw new Error("Not asked");
  }

  return { failing, load };
}
