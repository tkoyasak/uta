import { SearchIcon } from "./SearchIcon";
import "./app.css";
import "./header.css";

// Not the header and the entry of the app: the build draws this, and the date of that day would stay in it.
export const Waiting = () => (
  <>
    <header class="header">
      <div class="header-date" />
      <div class="header-notice" />
      <button type="button" class="header-search" aria-label="Search" disabled>
        <SearchIcon />
      </button>
    </header>
    <main class="page">
      <p class="page-waiting" role="status">
        Loading…
      </p>
    </main>
  </>
);
