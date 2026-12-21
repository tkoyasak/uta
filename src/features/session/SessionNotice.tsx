import { Show } from "solid-js";
import { session } from "../../entities/entries/session";
import "./SessionNotice.css";

export function SessionNotice() {
  return (
    <Show when={session() === "lapsed"}>
      <p class="session-notice" role="alert">
        Signed out, so edits stay on this device.{" "}
        <button type="button" class="session-notice-action" onClick={() => location.reload()}>
          Log in again
        </button>
      </p>
    </Show>
  );
}
