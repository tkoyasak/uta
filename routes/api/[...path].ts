import { defineHandler } from "void";

// Without this, an unknown /api/<path> falls through to the SPA's index.html with 200.
export default defineHandler((c) => c.notFound());
