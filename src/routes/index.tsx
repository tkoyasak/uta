import { createFileRoute, redirect } from "@tanstack/solid-router";
import { fetch } from "void/client";

export const Route = createFileRoute("/")({
  // Asks the Worker: a device clock behind it at midnight would otherwise open yesterday.
  loader: async ({ abortController }) => {
    const { today } = await fetch("/api/today", { signal: abortController.signal });
    throw redirect({ to: "/$date", params: { date: today } });
  },
});
