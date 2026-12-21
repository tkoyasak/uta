import { createFileRoute, redirect } from "@tanstack/solid-router";
import { todayIn } from "../libraries/date";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/$date", params: { date: todayIn() } });
  },
});
