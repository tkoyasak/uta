import { redirect } from "@tanstack/solid-router";
import { createSignal } from "solid-js";
import { asking } from "../diary/ask";
import type { LoadedEntry } from "../diary/types";
import type { Device } from "../writing/device";
import { loadEntry } from "../writing/load";

// Not left to the route's `errorComponent`: each retry would take its message away again.
export function createLoading(device: Device) {
  const [failing, setFailing] = createSignal(false);

  async function load(target: string, page: AbortSignal): Promise<LoadedEntry> {
    try {
      for await (const entry of asking((signal) => loadEntry(target, device, signal), page)) {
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

export const toToday = () =>
  redirect({ to: "/{-$date}", params: { date: undefined }, replace: true });
