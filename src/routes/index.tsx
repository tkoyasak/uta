import { createFileRoute } from "@tanstack/solid-router";
import { redirectToToday } from "../entities/entries/entries.functions";

export const Route = createFileRoute("/")({
  loader: () => redirectToToday(),
});
