import "./global.css";

// Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
// browser would then open its save dialog.
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
});
