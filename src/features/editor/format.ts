type Format = (source: string) => string | undefined;

let loading: Promise<Format> | undefined;

async function load(): Promise<Format> {
  const tidy = await import("@uta/tidy-markdown");
  await tidy.default();
  return tidy.format;
}

/** Loads the formatter on first use. A failed load is tried again by the next call. */
export function loadFormatter(): Promise<Format> {
  if (loading === undefined) {
    loading = load();
    loading.catch(() => {
      loading = undefined;
    });
  }
  return loading;
}
