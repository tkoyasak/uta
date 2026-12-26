import { render } from "@solidjs/web";
import "./global.css";
import { App } from "./App";

// Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
// browser would then open its save dialog.
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
});

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("index.html has no #root");
}
render(() => <App />, root);
