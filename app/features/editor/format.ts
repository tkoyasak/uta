import type { diff } from "../../../lib/diff";

export interface Formatter {
  format: (source: string) => string | undefined;
  diff: typeof diff;
}

let loading: Promise<Formatter> | undefined;

async function load(): Promise<Formatter> {
  const [tidy, parts] = await Promise.all([
    import("@uta/tidy-markdown"),
    import("../../../lib/diff"),
  ]);
  await tidy.default();
  return { format: tidy.format, diff: parts.diff };
}

/** Loads the formatter on first use. A failed load is tried again by the next call. */
export function loadFormatter(): Promise<Formatter> {
  if (loading === undefined) {
    loading = load();
    loading.catch(() => {
      loading = undefined;
    });
  }
  return loading;
}
