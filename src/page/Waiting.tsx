import { useRouter } from "@tanstack/solid-router";

export function Waiting() {
  const { failing } = useRouter().options.context.loading;
  return (
    <p class={["page-waiting", { "page-failing": failing() }]} role="status">
      {failing() ? "Couldn’t load. Trying again…" : "Loading…"}
    </p>
  );
}
