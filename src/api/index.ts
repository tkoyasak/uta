import { buildApp } from "./app";

export type { Api } from "./app";

// The only place in src/api/ that reads the clock, so that tests can fix the time.
export default buildApp({ now: () => new Date() });
