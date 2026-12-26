// The app before the rebuild kept unsaved text under these keys. Delete this file, like
// public/sw.js, once no device can hold them.
try {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("uta:unsent:")) {
      localStorage.removeItem(key);
    }
  }
} catch {
  // Storage that cannot be reached shows no diary text either.
}
