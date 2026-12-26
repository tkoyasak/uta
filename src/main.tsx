import { render } from "@solidjs/web";
import "./global.css";

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("index.html has no #root");
}
render(() => <h1>Uta</h1>, root);
