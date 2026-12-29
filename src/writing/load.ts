import type { LoadedEntry } from "../diary/types";
import type { Device } from "./device";

export async function loadEntry(
  target: string,
  device: Pick<Device, "load" | "drafts" | "locks">,
  signal?: AbortSignal,
): Promise<LoadedEntry> {
  const drafted = device.drafts.dates();
  const entry = await device.load(target, signal);
  await device.locks.whenFree(entry.date);
  // Not the answer at hand: a draft that is gone was saved meanwhile, and the answer may be older.
  return drafted.includes(entry.date) && device.drafts.read(entry.date) === undefined
    ? loadEntry(entry.date, device, signal)
    : entry;
}
