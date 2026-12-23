import { createFileRoute, redirect } from "@tanstack/react-router";
import { askToday } from "../features/editor/saving";

export const Route = createFileRoute("/")({
  loader: async () => {
    throw redirect({ to: "/$date", params: { date: await askToday() }, replace: true });
  },
});
