import { render } from "@solidjs/web";
import { App } from "./page/App";

document.body.replaceChildren();
render(() => <App />, document.body);
